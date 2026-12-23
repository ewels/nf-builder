// @vitest-environment jsdom
// The GitHub page's body (F-722), driven through the page: what the Commit and push dialog's host used to cover (F-409,
// F-410, F-413), and what a page adds (a draft and a running push that outlive it).
import { GithubError } from "@nf-builder/sources/github";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { pushStore } from "../src/github/push-store";
import { githubSync, watchProjects } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
import { GithubPage } from "../src/shell/github-page";
import { RailHost } from "../src/shell/rail";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

const SHA = "a".repeat(40);
const source = { kind: "github", repo: "o/n", ref: "main", sha: SHA } as const;
const noChanges = { added: [], modified: [], deleted: [], managed: [] };
const engine = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => engine.current,
}));
vi.mock("../src/code/text-diff", () => ({
  default: (p: {
    original: string;
    modified: string;
    sideBySide?: boolean;
  }) => (
    <div
      data-testid="stub"
      data-original={p.original}
      data-modified={p.modified}
      data-side={String(p.sideBySide)}
    />
  ),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let stop = () => {};
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  stop();
  act(() => root.unmount());
  host.remove();
  projectStore().setState({ status: INITIAL_STATUS });
  githubAccount().setState({ mode: "none", login: null, dialogOpen: false });
  githubSync().setState({
    current: null,
    currentId: null,
    remote: null,
    refreshFailed: false,
    changePath: null,
    createdWithRepo: new Set<string>(),
  });
  pushStore().setState({ sessions: {} });
});

const meta = { id: "p", name: "P", source } as unknown as ProjectMeta;
const client = {
  authenticated: true,
  repository: async () => ({ defaultBranch: "main" }),
  branchHead: async () => SHA,
  branchesWithPrefix: async () => [],
  listTree: async () => [],
  readBlob: async () => new TextEncoder().encode("baseline text").buffer,
};
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const settle = async () => {
  await flush();
  await flush();
};
/** The open project with its changes watched, and the page. */
const openPage = async (
  use: object = client,
  view: React.ReactElement = <GithubPage />,
  current: ProjectMeta = meta,
  mode: "token" | "none" = "token",
) => {
  act(() => {
    projectStore().setState({ status: { ...INITIAL_STATUS, current } });
    githubAccount().setState({
      mode,
      login: mode === "token" ? "octo" : null,
      client: () => use as never,
    });
    root.render(view);
  });
  stop = watchProjects(githubSync());
  await vi.waitFor(() =>
    expect(host.querySelector(".github-page")).not.toBeNull(),
  );
  await settle();
};
const leave = () => act(async () => root.render(<div />));
const comeBack = async () => {
  await act(async () => root.render(<GithubPage />));
  await settle();
};

const hooks: { onUpdate?: () => void } = {};
interface Options {
  readonly exists?: boolean;
  readonly pushed?: boolean;
  readonly messages?: string[];
  readonly hold?: Promise<void>;
  /** The changes are gone once recorded, and the ref update is accepted. */
  readonly accept?: boolean;
  readonly files?: readonly string[];
}
const pushable = (
  branchHead: () => string,
  created: string[],
  o: Options = {},
) => {
  const linked = o.pushed ? { ...source, pushed: true as const } : source;
  const state = { recorded: false, updates: 0 };
  const files = o.files ?? ["main.nf"];
  const read = () => ({
    kind: "ok",
    source: linked,
    changes: {
      ...noChanges,
      modified: state.recorded ? [] : [...files],
    },
    baselineShas: Object.fromEntries(files.map((f) => [f, `b-${f}`])),
    count: state.recorded ? 0 : files.length,
  });
  engine.current = {
    changes: async () => read(),
    pushPlan: async () => ({
      ok: true,
      source,
      changes: read().changes,
      files: [],
      deleted: [],
      deletedFiles: [],
    }),
    recordPush: async () => {
      if (o.accept) state.recorded = true;
      return { id: "p" };
    },
    readFile: async (path: string) => `current ${path}`,
  };
  return {
    ...client,
    state,
    branchHead: async () => branchHead(),
    commitTree: async () => "t0",
    createTree: async () => {
      await o.hold;
      return "t1";
    },
    createCommit: async (_r: unknown, c: { message: string }) => {
      o.messages?.push(c.message);
      return { sha: "c".repeat(40) };
    },
    updateBranch: async () => {
      state.updates++;
      hooks.onUpdate?.();
      return o.accept ? "updated" : "not-fast-forward";
    },
    createBranch: async (_r: unknown, name: string) => {
      created.push(name);
      return o.exists ? "exists" : "created";
    },
  };
};

const buttons = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
const named = (n: string) =>
  buttons().find((b) => b.textContent?.trim() === n) as HTMLButtonElement;
const push = () =>
  buttons().find((b) =>
    /^Commit and push \d+ files?$/.test(b.textContent?.trim() ?? ""),
  ) as HTMLButtonElement;
// a click focuses its button, as in Chromium; jsdom's click() doesn't
const pushNow = async () => {
  push().focus();
  act(() => push().click());
  await settle();
};
const radios = () => [
  ...host.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
];
const checked = () => radios().map((r) => r.checked);
const nameField = () =>
  host.querySelector(".push-target input[type='text']") as HTMLInputElement;
const subject = () => host.querySelector("input[required]") as HTMLInputElement;
const description = () => host.querySelector("textarea") as HTMLTextAreaElement;
const type = (el: HTMLInputElement | HTMLTextAreaElement, v: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const alert = () => host.querySelector('[role="alert"]')?.textContent ?? "";
const click = async (name: string) => {
  act(() => named(name).click());
  await settle();
};

describe("F-722 GitHub page body", () => {
  it("F-722 F-410 UX-63 ADR-0118: after the page adopts a legacy project's baseline the rail shows its change count", async () => {
    let adopted = false;
    const ok = {
      kind: "ok",
      source,
      changes: { ...noChanges, modified: ["main.nf", "a.nf"] },
      baselineShas: { "main.nf": "b1", "a.nf": "b2" },
      count: 2,
    };
    engine.current = {
      changes: async () => (adopted ? ok : { kind: "no-baseline", source }),
      adoptBaseline: async () => {
        adopted = true;
        return ok;
      },
      readFile: async () => "x",
    };
    await openPage(
      client,
      <>
        <RailHost />
        <GithubPage />
      </>,
    );
    const control = host.querySelector(".rail-github button") as HTMLElement;
    expect(control.getAttribute("aria-label")).toBe(
      "GitHub, 2 changes to push",
    );
    expect(host.textContent).toContain("Changes are compared with commit");
    expect(host.textContent).toContain("Signed in as octo");
  });

  it("F-722 step 2 UX-63: the first change shows its diff side by side; choosing another keeps the message, also after leaving the page", async () => {
    await openPage(
      pushable(() => SHA, [], { files: ["main.nf", "nextflow.config"] }),
    );
    const diff = () => host.querySelector(".github-diff") as HTMLElement;
    const stub = () => diff().querySelector('[data-testid="stub"]');
    await vi.waitFor(() => expect(stub()).not.toBeNull());
    expect(diff().getAttribute("aria-label")).toBe("Changes in main.nf");
    expect(diff().textContent).toContain("On GitHub");
    expect(diff().textContent).toContain("In this project");
    expect(stub()?.getAttribute("data-side")).toBe("true");
    expect(stub()?.getAttribute("data-modified")).toBe("current main.nf");
    expect(host.querySelector(".github-side")?.getAttribute("aria-label")).toBe(
      "Changes and commit",
    );
    type(subject(), "My subject");
    type(description(), "My description");
    act(() => radios()[1]?.click());
    type(nameField(), "feature/draft");
    await click("nextflow.config");
    expect(diff().getAttribute("aria-label")).toBe(
      "Changes in nextflow.config",
    );
    expect(subject().value).toBe("My subject");
    await leave();
    await comeBack();
    expect(subject().value).toBe("My subject");
    expect(description().value).toBe("My description");
    expect(checked()).toEqual([false, true]);
    expect(nameField().value).toBe("feature/draft");
    expect(named("nextflow.config").getAttribute("aria-current")).toBe("true");
  });

  it("F-722 step 3 IO-17: a push ends up to date, moves the focus to the result's link, keeps it across pages and empties the draft", async () => {
    await openPage(pushable(() => SHA, [], { pushed: true, accept: true }));
    type(subject(), "Mine");
    push().focus();
    await pushNow();
    expect(host.textContent).toContain("Pushed to main.");
    expect(host.textContent).toContain("There are no changes to push.");
    expect(host.textContent).toContain("No changes to push");
    expect(host.querySelector("textarea")).toBeNull();
    expect(document.activeElement?.textContent).toBe("View commit");
    await leave();
    await comeBack();
    expect(host.textContent).toContain("Pushed to main.");
    await click("Close");
    expect(host.textContent).not.toContain("Pushed to main.");
    expect(document.activeElement?.id).toBe("page-title");
    expect(pushStore().getState().sessions.p?.draft.subject).toBeNull();
  });

  it("F-722 step 3 IO-17: a running push goes on while the page is away and can't be started twice", async () => {
    let release = () => {};
    const hold = new Promise<void>((r) => {
      release = r;
    });
    const github = pushable(() => SHA, [], {
      pushed: true,
      accept: true,
      hold,
    });
    await openPage(github);
    await pushNow();
    expect(push().getAttribute("aria-disabled")).toBe("true");
    act(() => push().click());
    await leave();
    await comeBack();
    expect(host.textContent).toContain("Creating the tree…");
    expect(named("Check the branch again").disabled).toBe(true);
    act(() => push().click());
    release();
    await settle();
    expect(github.state.updates).toBe(1);
    expect(host.textContent).toContain("Pushed to main.");
  });

  it("F-722 step 4 IO-17: a refused fast-forward shows the error, looks again, chooses a new branch and focuses its name; the second click pushes there", async () => {
    let head = SHA;
    const created: string[] = [];
    await openPage(pushable(() => head, created, { pushed: true }));
    expect(checked()).toEqual([true, false]);
    head = "b".repeat(40);
    await pushNow();
    expect(alert()).toContain(
      "main changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.",
    );
    expect(created).toEqual([]);
    expect(checked()).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(true);
    expect(nameField().value).toMatch(/^nf-builder\/\d{4}-\d{2}-\d{2}-1$/);
    expect(document.activeElement).toBe(nameField());
    const name = nameField().value;
    await pushNow();
    expect(created).toEqual([name]);
    expect(host.textContent).toContain(`Pushed to the new branch ${name}.`);
  });

  it("F-722 step 4 IO-17 ADR-0118: a refused fast-forward on a branch that did not move says GitHub refused a direct commit", async () => {
    await openPage(pushable(() => SHA, [], { pushed: true }));
    await pushNow();
    expect(alert()).toContain("GitHub refused to update the branch");
    expect(checked()).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(false);
    expect(document.activeElement).toBe(nameField());
  });

  it("F-722 step 4 IO-17 ADR-0118: when the second look at the branch fails, it says only that the branch wasn't updated", async () => {
    let fail = false;
    hooks.onUpdate = () => {
      fail = true;
    };
    await openPage(
      pushable(
        () => {
          if (fail) throw new Error("offline");
          return SHA;
        },
        [],
        { pushed: true },
      ),
    );
    await pushNow();
    hooks.onUpdate = undefined;
    expect(alert()).toContain(
      "main wasn't updated. Push to a new branch instead.",
    );
    expect(radios()).toEqual([]);
  });

  it("F-722 step 4 UX-63: Check the branch again keeps New branch and the typed name, and leaves the direct option when it stops being possible", async () => {
    let head = SHA;
    await openPage(pushable(() => head, [], { pushed: true }));
    act(() => radios()[1]?.click());
    type(nameField(), "feature/mine");
    await click("Check the branch again");
    expect(checked()).toEqual([false, true]);
    expect(nameField().value).toBe("feature/mine");
    act(() => radios()[0]?.click());
    await click("Check the branch again");
    expect(checked()).toEqual([true, false]);
    head = "b".repeat(40);
    await click("Check the branch again");
    expect(radios()[0]?.disabled).toBe(true);
    expect(checked()).toEqual([false, true]);
  });

  it("F-722 step 4 IO-17: a taken name keeps the name and focuses it; another name then pushes", async () => {
    const created: string[] = [];
    await openPage(pushable(() => SHA, created, { exists: true }));
    expect(checked()).toEqual([false, true]);
    type(nameField(), "feature/taken");
    await pushNow();
    expect(created).toEqual(["feature/taken"]);
    expect(alert()).toContain(
      "A branch named feature/taken already exists on GitHub. Choose another name.",
    );
    expect(nameField().value).toBe("feature/taken");
    expect(document.activeElement).toBe(nameField());
    type(nameField(), "feature/free");
    await flush();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(nameField().getAttribute("aria-invalid")).toBe("false");
    await pushNow();
    expect(created).toEqual(["feature/taken", "feature/free"]);
  });

  it("F-722 step 4 UX-63 QA-33: after an account change a check that can't read the branch shows no earlier branch options", async () => {
    let fail = false;
    const github = pushable(
      () => {
        if (fail) throw new GithubError("not-found", "Not Found");
        return SHA;
      },
      [],
      { pushed: true },
    );
    await openPage(github);
    type(subject(), "Mine");
    act(() => radios()[1]?.click());
    type(nameField(), "feature/mine");
    fail = true;
    await click("Check the branch again");
    // the same account keeps them
    expect(radios()).toHaveLength(2);
    expect(nameField().value).toBe("feature/mine");
    for (const [mode, login] of [
      ["none", null],
      ["token", "other"],
    ] as const) {
      act(() =>
        githubAccount().setState((s) => ({
          mode,
          login,
          epoch: s.epoch + 1,
        })),
      );
      await settle();
      expect(radios()).toEqual([]);
      expect(host.querySelector(".push-target")).toBeNull();
      expect(subject().value).toBe("Mine");
    }
  });

  it("F-722 step 3 UX-63: the commit gets the message and the description, and a blank message can't be pushed", async () => {
    const messages: string[] = [];
    await openPage(pushable(() => SHA, [], { messages }));
    expect(subject().value).toBe("Update main.nf");
    expect(description().value).toBe("");
    type(subject(), "  Fix the thing  ");
    type(description(), "  Because it was broken.\nTwice.  ");
    act(() => radios()[0]?.click());
    await pushNow();
    expect(messages).toEqual([
      "Fix the thing\n\n  Because it was broken.\nTwice.",
    ]);
    type(subject(), "   ");
    expect(push().disabled).toBe(true);
  });

  it("F-722 F-413 step 1 UX-63: a project created with a repository starts on the direct option with its own message, on every visit", async () => {
    const github = pushable(() => SHA, []);
    act(() => githubSync().getState().markCreated("p"));
    await openPage(github);
    expect(checked()).toEqual([true, false]);
    expect(subject().value).toBe("Create P with nf-builder");
    expect(description().value).toBe("");
    await leave();
    await comeBack();
    expect(checked()).toEqual([true, false]);
    expect(subject().value).toBe("Create P with nf-builder");
  });

  it("F-722 F-413 UX-63: other projects, and pushed ones, default as before", async () => {
    await openPage(pushable(() => SHA, []));
    expect(checked()).toEqual([false, true]);
    expect(subject().value).toBe("Update main.nf");
    stop();
    pushStore().setState({ sessions: {} });
    act(() => githubSync().getState().markCreated("p"));
    await leave();
    await openPage(
      pushable(() => SHA, [], { pushed: true }),
      <GithubPage />,
      {
        ...meta,
        source: { ...source, pushed: true },
      },
    );
    expect(subject().value).toBe("Update main.nf");
  });

  it("F-722 F-413 UX-63: the direct option is never preselected when the branch can't be fast-forwarded", async () => {
    act(() => githubSync().getState().markCreated("p"));
    await openPage(pushable(() => "b".repeat(40), []));
    expect(checked()).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(true);
  });

  it("F-722 step 4 F-411 UX-63: a failed read of the changes says so and Retry reads again", async () => {
    engine.current = {
      changes: async () => {
        throw new Error("no");
      },
    };
    await openPage();
    expect(alert()).toContain("Couldn't check the changes");
    const real = githubSync().getState().refresh;
    const refresh = vi.fn(async () => {});
    act(() => githubSync().setState({ refreshFailed: true, refresh }));
    await click("Retry");
    githubSync().setState({ refresh: real });
    expect(refresh).toHaveBeenCalled();
  });

  it("F-722 step 5 UX-63: signed out, the page lists the changes and offers Sign in to GitHub…", async () => {
    await openPage(
      pushable(() => SHA, []),
      <GithubPage />,
      meta,
      "none",
    );
    expect(named("main.nf")).toBeDefined();
    expect(push()).toBeUndefined();
    await click("Sign in to GitHub…");
    expect(githubAccount().getState().dialogOpen).toBe(true);
    expect(host.textContent).toContain("Not signed in");
  });

  it("F-722 WCAG-2.4.3: when the chosen file stops being changed the focus goes to the title", async () => {
    pushable(() => SHA, []);
    await openPage(client);
    named("main.nf").focus();
    act(() =>
      githubSync().setState({
        current: {
          kind: "ok",
          source,
          changes: noChanges,
          baselineShas: {},
          count: 0,
        },
      }),
    );
    expect(document.activeElement?.id).toBe("page-title");
  });
});
