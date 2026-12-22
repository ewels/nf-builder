// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANGES_TAB_ID, canvasStore } from "../src/canvas/canvas-store";
import { githubAccount } from "../src/github/account-store";
import { PushDialogHost } from "../src/github/push-dialog-host";
import { githubSync, watchProjects } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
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
  default: (p: { original: string; modified: string }) => (
    <div
      data-testid="stub"
      data-original={p.original}
      data-modified={p.modified}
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
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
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
    push: { open: false, opener: null, returnFocus: true, handOff: false },
    changes: { path: null, focusPending: false },
    createdWithRepo: new Set<string>(),
  });
  canvasStore.setState({ summary: null, tabs: [], activeTab: null });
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
const openDialog = async (view: React.ReactElement, use: object = client) => {
  act(() => {
    projectStore().setState({
      status: { ...INITIAL_STATUS, current: meta },
    });
    githubAccount().setState({
      mode: "token",
      login: "octo",
      client: () => use as never,
    });
    root.render(view);
  });
  stop = watchProjects(githubSync());
  await flush();
  act(() => githubSync().getState().openPush());
  await flush();
  await flush();
};

describe("F-409 F-410 F-411 push dialog host", () => {
  it("F-410 UX-63 ADR-0118: after the push dialog adopts a legacy project's baseline the rail shows its change count", async () => {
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
    };
    await openDialog(
      <>
        <RailHost />
        <PushDialogHost />
      </>,
    );
    const control = host.querySelector(".rail-github button") as HTMLElement;
    expect(control.getAttribute("aria-label")).toBe(
      "GitHub, 2 changes to push",
    );
    expect(control.querySelector(".rail-count")?.textContent).toBe("2");
  });

  it("F-413 UX-63: a push dialog opened with no opener (right after creating a repository) returns focus to the rail's GitHub button when it closes (WCAG 2.4.3)", async () => {
    engine.current = {
      changes: async () => ({
        kind: "ok",
        source,
        changes: { ...noChanges, modified: ["main.nf"] },
        baselineShas: { "main.nf": "b1" },
        count: 1,
      }),
    };
    await openDialog(
      <>
        <RailHost />
        <PushDialogHost />
      </>,
    );
    expect(githubSync().getState().push.opener).toBeNull();
    await vi.waitFor(() =>
      expect(document.querySelector("dialog")).not.toBeNull(),
    );
    act(() => githubSync().getState().closePush());
    await flush();
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(
      document.querySelector(".rail-github button"),
    );
  });

  it("F-411 UX-63: after a failed push a changed path still closes the dialog and opens the Changes tab on that file, without returning focus to the rail's GitHub button", async () => {
    const ok = {
      kind: "ok",
      source,
      changes: { ...noChanges, modified: ["main.nf"] },
      baselineShas: { "main.nf": "b1" },
      count: 1,
    };
    engine.current = {
      changes: async () => ok,
      pushPlan: async () => ({
        ok: false,
        revision: 1,
        code: "x",
        message: "The project couldn't be read.",
        path: null,
      }),
      readFile: async () => "current text",
    };
    canvasStore.setState({
      summary: { revision: 1, workflows: [], files: [] } as never,
      tabs: [],
      activeTab: null,
    });
    await openDialog(
      <>
        <RailHost />
        <PushDialogHost />
      </>,
    );
    const buttons = () => [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const named = (n: string) =>
      buttons().find((b) => b.textContent?.trim() === n) as HTMLButtonElement;
    await vi.waitFor(() => expect(named("Commit and push")).toBeTruthy());
    act(() => named("Commit and push").click());
    await flush();
    expect(document.body.textContent).toContain("The push didn't start");
    expect(githubSync().getState().changes.focusPending).toBe(false);
    act(() => named("main.nf").click());
    await flush();
    await flush();
    expect(githubSync().getState().push.open).toBe(false);
    expect(document.querySelector("dialog")).toBeNull();
    expect(githubSync().getState().changes.path).toBe("main.nf");
    expect(githubSync().getState().changes.focusPending).toBe(true);
    expect(canvasStore.getState().tabs.map((t) => t.id)).toEqual([
      CHANGES_TAB_ID,
    ]);
    expect(canvasStore.getState().activeTab).toBe(CHANGES_TAB_ID);
    expect(document.activeElement).not.toBe(
      document.querySelector(".rail-github button"),
    );
  });

  it("F-409 UX-63: a commit message, description, target and branch name edited before showing a change are still there when the dialog opens again; closing the dialog any other way resets them", async () => {
    const github = pushable(() => SHA, [], false, true);
    canvasStore.setState({
      summary: { revision: 1, workflows: [], files: [] } as never,
      tabs: [],
      activeTab: null,
    });
    await openDialog(<PushDialogHost />, github);
    const subject = () =>
      document.querySelector("input[required]") as HTMLInputElement;
    const description = () =>
      document.querySelector("textarea") as HTMLTextAreaElement;
    const fresh = subject().value;
    const freshDescription = description().value;
    setValue(subject(), "My subject");
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set?.call(description(), "My description");
      description().dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => radios()[1]?.click());
    await flush();
    setValue(nameField(), "feature/draft");
    // show a change: the dialog closes
    act(() => named("main.nf").click());
    await flush();
    expect(document.querySelector("dialog")).toBeNull();
    act(() => githubSync().getState().openPush());
    await flush();
    await flush();
    expect(subject().value).toBe("My subject");
    expect(description().value).toBe("My description");
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(nameField().value).toBe("feature/draft");
    // any other close resets
    act(() => named("Cancel").click());
    await flush();
    expect(document.querySelector("dialog")).toBeNull();
    act(() => githubSync().getState().openPush());
    await flush();
    await flush();
    expect(subject().value).toBe(fresh);
    expect(description().value).toBe(freshDescription);
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
  });

  const hooks: { onUpdate?: () => void } = {};
  const setValue = (el: HTMLInputElement, v: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const pushable = (
    branchHead: () => string,
    created: string[],
    exists = false,
    pushed = false,
    messages: string[] = [],
  ) => {
    const linked = pushed ? { ...source, pushed: true as const } : source;
    engine.current = {
      changes: async () => ({
        kind: "ok",
        source: linked,
        changes: { ...noChanges, modified: ["main.nf"] },
        baselineShas: { "main.nf": "b1" },
        count: 1,
      }),
      pushPlan: async () => ({
        ok: true,
        source,
        changes: { ...noChanges, modified: ["main.nf"] },
        files: [],
        deleted: [],
        deletedFiles: [],
      }),
      recordPush: async () => ({ id: "p" }),
    };
    return {
      ...client,
      branchHead: async () => branchHead(),
      commitTree: async () => "t0",
      createTree: async () => "t1",
      createCommit: async (_r: unknown, c: { message: string }) => {
        messages.push(c.message);
        return { sha: "c".repeat(40) };
      },
      updateBranch: async () => {
        hooks.onUpdate?.();
        return "not-fast-forward";
      },
      createBranch: async (_r: unknown, name: string) => {
        created.push(name);
        return exists ? "exists" : "created";
      },
    };
  };
  const named = (n: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent?.trim() === n,
    ) as HTMLButtonElement;
  const radios = () => [
    ...document.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ];
  const nameField = () =>
    document.querySelector(
      ".push-target input[type='text']",
    ) as HTMLInputElement;

  it("F-409 IO-17 UX-63: a refused fast-forward shows the error, looks again, and returns to ready with New branch selected and a fresh free name; the second click pushes there", async () => {
    let head = SHA;
    const created: string[] = [];
    const github = pushable(() => head, created, false, true);
    await openDialog(<PushDialogHost />, github);
    // a project nf-builder has pushed before defaults to its branch
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    head = "b".repeat(40); // main moves after the check
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "main changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.",
    );
    expect(created).toEqual([]);
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(true);
    expect(nameField().value).toMatch(/^nf-builder\/\d{4}-\d{2}-\d{2}-1$/);
    // the cursor goes to the name
    expect(document.activeElement).toBe(nameField());
    const name = nameField().value;
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(created).toEqual([name]);
    expect(document.body.textContent).toContain(
      `Pushed to the new branch ${name}.`,
    );
  });

  it("F-409 IO-17 UX-63 ADR-0118: a refused fast-forward on a branch that did not move says GitHub refused a direct commit (it may be protected), selects New branch and keeps the direct option enabled", async () => {
    const created: string[] = [];
    const github = pushable(() => SHA, created, false, true);
    await openDialog(<PushDialogHost />, github);
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    const alert = document.querySelector('[role="alert"]')?.textContent ?? "";
    expect(alert).toContain("GitHub refused to update the branch");
    expect(alert).toContain(
      "GitHub didn't accept a direct commit to main; it may be protected. Push to a new branch and open a pull request instead.",
    );
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(false);
    expect(document.activeElement).toBe(nameField());
    expect(created).toEqual([]);
  });

  it("F-409 IO-17 UX-63 ADR-0118: when the second look at the branch fails, the refused fast-forward says only that the branch wasn't updated", async () => {
    let fail = false;
    hooks.onUpdate = () => {
      fail = true;
    };
    const github = pushable(
      () => {
        if (fail) throw new Error("offline");
        return SHA;
      },
      [],
      false,
      true,
    );
    await openDialog(<PushDialogHost />, github);
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "main wasn't updated. Push to a new branch instead.",
    );
    // with no head to compare, the push options wait for the next check
    expect(radios()).toEqual([]);
  });

  it("F-409 UX-63: Check the branch again keeps New branch and the typed name when the direct option is still possible, and switches to New branch when it no longer is", async () => {
    let head = SHA;
    const github = pushable(() => head, [], false, true);
    await openDialog(<PushDialogHost />, github);
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    // the user chose New branch on purpose: a second look keeps it
    act(() => radios()[1]?.click());
    await flush();
    setValue(nameField(), "feature/mine");
    act(() => named("Check the branch again").click());
    await flush();
    await flush();
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(nameField().value).toBe("feature/mine");
    // back on the direct option, then the branch moves: it is no longer possible
    act(() => radios()[0]?.click());
    expect(radios()[0]?.checked).toBe(true);
    act(() => named("Check the branch again").click());
    await flush();
    await flush();
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    head = "b".repeat(40);
    act(() => named("Check the branch again").click());
    await flush();
    await flush();
    expect(radios()[0]?.disabled).toBe(true);
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
  });

  it("F-409 IO-17 UX-63: choosing New branch and an existing name shows ref-exists, keeps the name and focuses the field; another name then pushes", async () => {
    const created: string[] = [];
    const github = pushable(() => SHA, created, true);
    await openDialog(<PushDialogHost />, github);
    // never pushed: New branch is the default even though the branch can be fast-forwarded
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(false);
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(nameField(), "feature/taken");
      nameField().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await flush();
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(created).toEqual(["feature/taken"]);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "A branch named feature/taken already exists on GitHub. Choose another name.",
    );
    expect(nameField().value).toBe("feature/taken");
    expect(radios()[1]?.checked).toBe(true);
    expect(document.activeElement).toBe(nameField());
    // the field is described by the message, and editing the name clears it
    const described = (nameField().getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "");
    expect(described.join(" ")).toContain("already exists on GitHub");
    setValue(nameField(), "feature/free");
    await flush();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(nameField().getAttribute("aria-invalid")).toBe("false");
    expect(nameField().getAttribute("aria-describedby")).toBeNull();
    // the same fake still says the name exists: the push reaches the new name
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(created).toEqual(["feature/taken", "feature/free"]);
    expect(nameField().value).toBe("feature/free");
  });

  it("F-409 UX-63: the default message fills Commit message with its first line and Extended description with the rest; the commit gets both, and Commit and push is disabled while the subject is blank", async () => {
    const messages: string[] = [];
    const github = pushable(() => SHA, [], false, false, messages);
    await openDialog(<PushDialogHost />, github);
    const subject = () =>
      document.querySelector("input[type='text']") as HTMLInputElement;
    const area = () =>
      document.querySelector("textarea") as HTMLTextAreaElement;
    expect(subject().value).toBe("Update main.nf");
    expect(area().value).toBe("");
    const type = (el: HTMLInputElement | HTMLTextAreaElement, v: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(el),
          "value",
        )?.set?.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    type(subject(), "  Fix the thing  ");
    type(area(), "  Because it was broken.\nTwice.  ");
    act(() => radios()[0]?.click());
    act(() => named("Commit and push").click());
    await flush();
    await flush();
    expect(messages).toEqual([
      "Fix the thing\n\n  Because it was broken.\nTwice.",
    ]);
    type(subject(), "   ");
    expect(named("Commit and push").disabled).toBe(true);
  });

  const subjectField = () =>
    document.querySelector("input[required]") as HTMLInputElement;

  it('F-413 step 1 UX-63 IO-17: opened for a project created with a repository, never pushed and able to fast-forward, the dialog selects Commit directly to the default branch and the commit message is "Create <project> with nf-builder", on every opening until the first push; without it the default is still a new branch (ADR 0118 point 12)', async () => {
    const github = pushable(() => SHA, [], false, false);
    act(() => githubSync().getState().markCreated("p"));
    await openDialog(<PushDialogHost />, github);
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    expect(subjectField().value).toBe("Create P with nf-builder");
    expect(document.querySelector("textarea")?.value).toBe("");
    // closing without pushing keeps it for the next opening
    act(() => named("Cancel").click());
    await flush();
    act(() => githubSync().getState().openPush());
    await flush();
    await flush();
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    expect(subjectField().value).toBe("Create P with nf-builder");
  });

  it("F-413 UX-63: a project that was not created with a repository still defaults to a new branch and the changes' message", async () => {
    const github = pushable(() => SHA, [], false, false);
    await openDialog(<PushDialogHost />, github);
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(subjectField().value).not.toBe("Create P with nf-builder");
  });

  it("F-413 UX-63: once the project has been pushed, the created-here default no longer applies", async () => {
    const github = pushable(() => SHA, [], false, true);
    act(() => githubSync().getState().markCreated("p"));
    const writable = meta as { source: unknown };
    writable.source = { ...source, pushed: true };
    try {
      await openDialog(<PushDialogHost />, github);
    } finally {
      writable.source = source;
    }
    expect(subjectField().value).not.toBe("Create P with nf-builder");
  });

  it("F-413 UX-63: the direct option is never preselected when the branch can't be fast-forwarded", async () => {
    const github = pushable(() => "b".repeat(40), [], false, false);
    act(() => githubSync().getState().markCreated("p"));
    await openDialog(<PushDialogHost />, github);
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
    expect(radios()[0]?.disabled).toBe(true);
  });

  it("F-413 UX-63: showing a change and coming back keeps the created-here subject", async () => {
    const github = pushable(() => SHA, [], false, false);
    canvasStore.setState({
      summary: { revision: 1, workflows: [], files: [] } as never,
      tabs: [],
      activeTab: null,
    });
    act(() => githubSync().getState().markCreated("p"));
    await openDialog(<PushDialogHost />, github);
    act(() => named("main.nf").click());
    await flush();
    expect(document.querySelector("dialog")).toBeNull();
    act(() => githubSync().getState().openPush());
    await flush();
    await flush();
    expect(subjectField().value).toBe("Create P with nf-builder");
  });
});
