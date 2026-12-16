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
});
