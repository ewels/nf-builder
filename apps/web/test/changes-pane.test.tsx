// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChangesPane from "../src/github/changes-pane";
import { githubSync } from "../src/github/sync-store";

const project = vi.hoisted(() => ({
  state: {
    status: {
      current: {
        id: "a",
        source: { kind: "github", repo: "o/n", ref: "main", sha: "x" },
      },
    },
  } as { status: { current: unknown } },
}));
vi.mock("../src/project/project-store", () => ({
  useProjects: (select: (s: typeof project.state) => unknown) =>
    select(project.state),
  projectStore: () => ({
    getState: () => project.state,
    subscribe: () => () => {},
  }),
}));
vi.mock("../src/engine/engine-client", () => ({ getEngine: () => ({}) }));
vi.mock("../src/github/account-store", () => ({
  useGithubAccount: (select: (s: { epoch: number }) => unknown) =>
    select({ epoch: 0 }),
  githubAccount: () => ({ getState: () => ({ client: () => ({}) }) }),
}));
vi.mock("../src/github/push-diff", () => ({
  PushDiffLoader: () => <div data-testid="diff" />,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const ok = (path: string) => ({
  kind: "ok" as const,
  source: { kind: "github", repo: "o/n", ref: "main", sha: "x" } as never,
  changes: { added: [], modified: [path], deleted: [], managed: [] },
  baselineShas: { [path]: "s" },
  count: 1,
});
const open = (id: string) => {
  project.state = {
    status: {
      current: {
        id,
        source: { kind: "github", repo: "o/n", ref: "main", sha: "x" },
      },
    },
  };
};

describe("F-411 Changes pane", () => {
  it("F-411 UX-63 WCAG-2.4.3: a hand-off in project A, then another in linked project B, focuses the selected row both times", async () => {
    const sync = githubSync();
    open("a");
    sync.setState({ current: ok("a.nf"), currentId: "a" });
    sync.getState().selectChange("a.nf", { focus: true });
    await act(async () => root.render(<ChangesPane />));
    expect(document.activeElement?.textContent).toBe("a.nf");
    expect(sync.getState().changes.focusPending).toBe(false);
    // switching project resets the selection (watchProjects does this)
    open("b");
    sync.setState({
      current: ok("b.nf"),
      currentId: "b",
      changes: { path: null, focusPending: false },
    });
    await act(async () => root.render(<ChangesPane />));
    (document.activeElement as HTMLElement).blur();
    sync.getState().selectChange("b.nf", { focus: true });
    await act(async () => root.render(<ChangesPane />));
    expect(document.activeElement?.textContent).toBe("b.nf");
  });

  it("F-411 UX-63 WCAG-2.4.3: a hand-off while the changes are still loading focuses the row once the list appears", async () => {
    const sync = githubSync();
    open("c");
    sync.setState({
      current: null,
      currentId: null,
      refreshFailed: false,
      changes: { path: null, focusPending: false },
    });
    sync.getState().selectChange("c.nf", { focus: true });
    await act(async () => root.render(<ChangesPane />));
    expect(document.activeElement).toBe(document.body);
    expect(sync.getState().changes.focusPending).toBe(true);
    await act(async () =>
      sync.setState({ current: ok("c.nf"), currentId: "c" }),
    );
    expect(document.activeElement?.textContent).toBe("c.nf");
    expect(sync.getState().changes.focusPending).toBe(false);
  });

  it("F-411 UX-63: when the read failed the tab says so and Retry reads again", async () => {
    const sync = githubSync();
    open("d");
    const refresh = vi.fn(async () => {});
    sync.setState({
      current: null,
      currentId: null,
      refreshFailed: true,
      refresh,
    });
    await act(async () => root.render(<ChangesPane />));
    expect(host.textContent).toContain("The changes couldn't be read.");
    await act(async () =>
      (
        [...host.querySelectorAll("button")].find(
          (b) => b.textContent === "Retry",
        ) as HTMLElement
      ).click(),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
