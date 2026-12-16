// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { GithubControlHost } from "../src/github/github-control";
import { PushDialogHost } from "../src/github/push-dialog-host";
import { githubSync, watchProjects } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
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
    push: { open: false, opener: null },
  });
});

const meta = { id: "p", name: "P", source } as unknown as ProjectMeta;
const client = {
  authenticated: true,
  repository: async () => ({ defaultBranch: "main" }),
  branchHead: async () => SHA,
  listTree: async () => [],
  readBlob: async () => new TextEncoder().encode("baseline text").buffer,
};
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const openDialog = async (view: React.ReactElement) => {
  act(() => {
    projectStore().setState({
      status: { ...INITIAL_STATUS, current: meta },
    });
    githubAccount().setState({
      mode: "token",
      login: "octo",
      client: () => client as never,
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
  it("F-410 UX-63 ADR-0117: after the push dialog adopts a legacy project's baseline the header shows its change count", async () => {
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
        <GithubControlHost />
        <PushDialogHost />
      </>,
    );
    const control = host.querySelector(".github-control") as HTMLElement;
    expect(control.textContent).toBe("2 changes");
  });

  it("F-411 UX-63: after a failed push the diffs of the changed paths still open", async () => {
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
    await openDialog(<PushDialogHost />);
    const buttons = () => [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const named = (n: string) =>
      buttons().find((b) => b.textContent?.trim() === n) as HTMLButtonElement;
    await vi.waitFor(() => expect(named("Commit and push")).toBeTruthy());
    act(() => named("Commit and push").click());
    await flush();
    expect(document.body.textContent).toContain("The push didn't start");
    act(() => named("main.nf").click());
    await flush();
    await flush();
    const stub = document.querySelector("[data-testid=stub]");
    expect(stub?.getAttribute("data-original")).toBe("baseline text");
    expect(stub?.getAttribute("data-modified")).toBe("current text");
    expect(named("main.nf").getAttribute("aria-expanded")).toBe("true");
  });
});
