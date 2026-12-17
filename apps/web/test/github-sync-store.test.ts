import { describe, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { createGithubSyncStore, watchProjects } from "../src/github/sync-store";
import type {
  ProjectChanges,
  WorkspaceApi,
  WorkspaceStatus,
} from "../src/workspace/types";

const source = (sha: string) =>
  ({ kind: "github", repo: "o/n", ref: "main", sha }) as never;
const meta = (id: string, sha = "a".repeat(40)) =>
  ({ id, source: source(sha) }) as never;
const status = (
  id: string | null,
  save: "saved" | "saving" = "saved",
  sha?: string,
) =>
  ({
    current: id === null ? null : meta(id, sha),
    save: { status: save, error: null },
  }) as unknown as WorkspaceStatus;
const ok = (n: number): ProjectChanges => ({
  kind: "ok",
  source: source("a".repeat(40)),
  changes: { added: [], modified: [], deleted: [], managed: [] },
  baselineShas: {},
  count: n,
});

function setup() {
  const projects = createStore<{ status: WorkspaceStatus }>(() => ({
    status: status(null),
  }));
  const changes = vi.fn(async (_id: string) => ok(2));
  const changeCounts = vi.fn(async () => ({ p: 2, q: null }));
  const workspace = { changes, changeCounts } as unknown as WorkspaceApi;
  const deps = { workspace: () => workspace, projects: () => projects };
  const sync = createGithubSyncStore(deps);
  const stop = watchProjects(sync, deps);
  const set = (s: WorkspaceStatus) => projects.setState({ status: s });
  return { sync, set, changes, changeCounts, stop };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("F-410 step 1 UX-63: the sync store", () => {
  it("F-410 UX-63: it reads the changes when a project opens, when its source moves and when a save finishes, and never polls", async () => {
    const t = setup();
    t.set(status("p"));
    await settle();
    expect(t.changes).toHaveBeenCalledTimes(1);
    expect(t.sync.getState()).toMatchObject({ currentId: "p" });
    expect(t.sync.getState().current).toMatchObject({ count: 2 });
    t.set(status("p", "saving"));
    await settle();
    expect(t.changes).toHaveBeenCalledTimes(1);
    t.set(status("p", "saved"));
    await settle();
    expect(t.changes).toHaveBeenCalledTimes(2);
    t.set(status("p", "saved", "b".repeat(40)));
    await settle();
    expect(t.changes).toHaveBeenCalledTimes(3);
    t.set(status(null));
    await settle();
    expect(t.sync.getState()).toMatchObject({ current: null, currentId: null });
    t.stop();
  });

  it("F-410 UX-63: an answer for a project that is no longer open is dropped", async () => {
    const t = setup();
    let release: (c: ProjectChanges) => void = () => undefined;
    t.changes.mockImplementationOnce(
      () => new Promise<ProjectChanges>((r) => (release = r)),
    );
    t.set(status("p"));
    t.set(status("q"));
    await settle();
    release(ok(9));
    await settle();
    expect(t.sync.getState().currentId).toBe("q");
    expect(t.sync.getState().current).toMatchObject({ count: 2 });
    t.stop();
  });

  it("F-410 step 2 UX-63: loadCounts keeps the counts, and a failure keeps the ones shown", async () => {
    const t = setup();
    await t.sync.getState().loadCounts();
    expect(t.sync.getState().counts).toEqual({ p: 2, q: null });
    t.changeCounts.mockRejectedValueOnce(new Error("x"));
    await t.sync.getState().loadCounts();
    expect(t.sync.getState().counts).toEqual({ p: 2, q: null });
    t.stop();
  });

  it("F-411 UX-63: selectChange sets the Changes tab's path and sets the one-shot focusPending only when asked; opening another project clears it", async () => {
    const t = setup();
    t.set(status("p"));
    await settle();
    expect(t.sync.getState().changes).toEqual({
      path: null,
      focusPending: false,
    });
    t.sync.getState().selectChange("main.nf");
    expect(t.sync.getState().changes).toEqual({
      path: "main.nf",
      focusPending: false,
    });
    t.sync.getState().selectChange("a.md", { focus: true });
    expect(t.sync.getState().changes).toEqual({
      path: "a.md",
      focusPending: true,
    });
    t.sync.getState().consumeFocus();
    expect(t.sync.getState().changes.focusPending).toBe(false);
    t.sync.getState().selectChange("a.md", { focus: true });
    // a save or a new source in the same project keeps the selection
    t.set(status("p", "saved", "b".repeat(40)));
    await settle();
    expect(t.sync.getState().changes.path).toBe("a.md");
    t.set(status("q"));
    await settle();
    expect(t.sync.getState().changes).toEqual({
      path: null,
      focusPending: false,
    });
    t.stop();
  });

  it("F-411 UX-63 WCAG-2.4.3: a hand-off in the next project sets focusPending again after the project change cleared it", async () => {
    const t = setup();
    t.set(status("p"));
    await settle();
    t.sync.getState().selectChange("a.md", { focus: true });
    t.sync.getState().consumeFocus();
    t.set(status("q"));
    await settle();
    t.sync.getState().selectChange("b.md", { focus: true });
    expect(t.sync.getState().changes).toEqual({
      path: "b.md",
      focusPending: true,
    });
    t.stop();
  });

  it("F-411 UX-63: a failed read sets refreshFailed, and a later good read clears it", async () => {
    const t = setup();
    t.changes.mockRejectedValueOnce(new Error("offline"));
    t.set(status("p"));
    await settle();
    expect(t.sync.getState().refreshFailed).toBe(true);
    await t.sync.getState().refresh();
    expect(t.sync.getState().refreshFailed).toBe(false);
    expect(t.sync.getState().current).toMatchObject({ count: 2 });
    t.stop();
  });

  it("F-411 UX-63: closePush({ returnFocus: false, handOff: true }) records both; openPush resets them", () => {
    const t = setup();
    const s = t.sync.getState();
    s.openPush();
    expect(t.sync.getState().push).toMatchObject({
      open: true,
      returnFocus: true,
      handOff: false,
    });
    s.closePush({ returnFocus: false, handOff: true });
    expect(t.sync.getState().push).toMatchObject({
      open: false,
      returnFocus: false,
      handOff: true,
    });
    s.openPush();
    expect(t.sync.getState().push).toMatchObject({
      open: true,
      returnFocus: true,
      handOff: false,
    });
    s.closePush();
    expect(t.sync.getState().push).toMatchObject({
      returnFocus: true,
      handOff: false,
    });
    t.stop();
  });

  it("F-413 UX-63: markCreated keeps the project id in a memory-only set, once", () => {
    const t = setup();
    expect(t.sync.getState().createdWithRepo.size).toBe(0);
    t.sync.getState().markCreated("p");
    t.sync.getState().markCreated("p");
    t.sync.getState().markCreated("q");
    expect([...t.sync.getState().createdWithRepo]).toEqual(["p", "q"]);
    t.stop();
  });
});
