import { GithubError } from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import { createStore } from "zustand/vanilla";
import { createPushStore } from "../src/github/push-store";
import type { GithubSyncStore } from "../src/github/sync-store";
import type { ToastInput } from "../src/ui/toast-store";
import type { ProjectMeta } from "../src/workspace/types";

const SHA = "a".repeat(40);
const source = { kind: "github", repo: "o/n", ref: "main", sha: SHA } as const;
const changes = { added: [], modified: ["main.nf"], deleted: [], managed: [] };
const none = { added: [], modified: [], deleted: [], managed: [] };

const gate = () => {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open: () => open() };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Two linked projects, `p` open, each with one change until it is pushed. */
function setup() {
  const projects = new Map(
    (["p", "q"] as const).map((id) => [
      id,
      {
        id,
        name: id.toUpperCase(),
        source: { ...source, pushed: true },
      } as unknown as ProjectMeta,
    ]),
  );
  const state = {
    open: "p" as string,
    epoch: 1,
    shown: true,
    pushed: new Set<string>(),
    created: [] as string[],
    refs: [] as string[],
    recorded: [] as string[],
    checks: 0,
    head: SHA,
    events: [] as string[],
    fail: null as Error | null,
    planFail: null as Error | null,
    unrecorded: null as string | null,
    exists: false,
    refused: false,
    headFail: null as Error | null,
    hold: null as Promise<void> | null,
    holdCheck: null as Promise<void> | null,
  };
  const read = (id: string) => ({
    kind: "ok" as const,
    source: { ...source, pushed: true as const },
    changes: state.pushed.has(id) ? none : changes,
    baselineShas: { "main.nf": "b1" },
    count: state.pushed.has(id) ? 0 : 1,
  });
  const sync = createStore(() => ({
    current: read("p") as ReturnType<typeof read> | null,
    currentId: "p" as string | null,
    createdWithRepo: new Set<string>(),
    refresh: async () => {
      state.events.push("refresh");
      sync.setState({ current: read(state.open), currentId: state.open });
    },
  }));
  const workspace = {
    changes: async (id: string) => {
      state.checks++;
      await state.holdCheck;
      return read(id);
    },
    pushPlan: async (id: string) => {
      if (state.planFail !== null) throw state.planFail;
      return id === state.open
        ? {
            ok: true,
            source,
            changes,
            files: [],
            deleted: [],
            deletedFiles: [],
          }
        : { ok: false, message: "Open the project to push it." };
    },
    recordPush: async (id: string) => {
      if (state.unrecorded !== null) throw new Error(state.unrecorded);
      state.recorded.push(id);
      state.pushed.add(id);
      return projects.get(id as "p");
    },
  };
  const client = {
    authenticated: true,
    repository: async () => ({ defaultBranch: "main" }),
    branchHead: async () => {
      if (state.headFail !== null) throw state.headFail;
      return state.head;
    },
    branchesWithPrefix: async () => [],
    commitTree: async () => "t0",
    createTree: async () => {
      await state.hold;
      if (state.fail !== null) throw state.fail;
      return "t1";
    },
    createCommit: async () => ({ sha: "c".repeat(40) }),
    updateBranch: async (_r: unknown, branch: string) => {
      state.refs.push(branch);
      return state.refused ? "not-fast-forward" : "updated";
    },
    createBranch: async (_r: unknown, name: string) => {
      state.created.push(name);
      return state.exists ? "exists" : "created";
    },
  };
  const toasts: ToastInput[] = [];
  const noted: unknown[][] = [];
  const store = createPushStore({
    flow: () => ({
      workspace: () => workspace as never,
      client: () => client as never,
      now: () => new Date("2026-12-23T12:00:00Z"),
      noteRemote: (...a: unknown[]) => noted.push(a),
    }),
    sync: () => sync as unknown as GithubSyncStore,
    project: (id) => projects.get(id as "p") ?? null,
    isOpen: (id) => id === state.open,
    epoch: () => state.epoch,
    shown: (id) => state.shown && id === state.open,
    notify: (t) => toasts.push(t),
  });
  const session = (id = "p") => {
    const s = store.getState().sessions[id];
    if (s === undefined) throw new Error(`no session ${id}`);
    return s;
  };
  const enter = (id = "p") => store.getState().enter(id);
  const push = (id = "p") => store.getState().push(id);
  return { state, store, session, enter, push, toasts, sync, noted, projects };
}

describe("F-722 push store", () => {
  it("F-722 step 2 UX-63: each project keeps its own draft and check", async () => {
    const t = setup();
    await t.enter();
    t.store.getState().edit("p", { subject: "Mine" });
    t.state.open = "q";
    await t.enter("q");
    expect(t.session("q").draft.subject).toBeNull();
    expect(t.session("p").draft.subject).toBe("Mine");
    expect(t.session("p").phase.kind).toBe("ready");
  });

  it("F-722 IO-17: a push goes to the branch, refreshes before the result shows, empties the draft and checks again", async () => {
    const t = setup();
    await t.enter();
    t.store.getState().edit("p", { subject: "Mine" });
    t.state.events.length = 0;
    const checks = t.state.checks;
    t.store.subscribe((s) => {
      if (s.sessions.p?.last && !t.state.events.includes("last"))
        t.state.events.push("last");
    });
    await t.push();
    await tick();
    expect(t.state.refs).toEqual(["main"]);
    expect(t.state.events.slice(0, 2)).toEqual(["refresh", "last"]);
    expect(t.state.checks).toBeGreaterThan(checks);
    expect(t.session().last?.result.branch).toBe("main");
    expect(t.session().draft.subject).toBeNull();
    expect(t.session().phase.kind).toBe("ready");
    expect(t.toasts).toEqual([]);
  });

  it("F-722 IO-17: a second push while one runs does nothing, nor does entering or checking again", async () => {
    const t = setup();
    await t.enter();
    const held = gate();
    t.state.hold = held.wait;
    const first = t.push();
    expect(t.session().phase.kind).toBe("pushing");
    const checks = t.state.checks;
    const second = t.push();
    await t.enter();
    t.state.epoch = 2;
    await t.enter();
    await t.store.getState().prepare("p");
    expect(t.state.checks).toBe(checks);
    expect(t.session().phase.kind).toBe("pushing");
    held.open();
    await Promise.all([first, second]);
    expect(t.state.refs).toEqual(["main"]);
    expect(t.state.recorded).toEqual(["p"]);
  });

  it("F-722 UX-63: an earlier check of the same project is dropped", async () => {
    const t = setup();
    const held = gate();
    t.state.holdCheck = held.wait;
    const first = t.enter();
    t.state.holdCheck = null;
    await t.store.getState().prepare("p");
    const after = t.session();
    held.open();
    await first;
    expect(t.session()).toBe(after);
  });

  const token = "ghp_secretsecretsecretsecretsecretsecret";

  it("F-722 step 4 UX-63 QA-33: a failed check says so, without the error's own words, and can be run again", async () => {
    const t = setup();
    t.state.holdCheck = Promise.reject(new Error(`bad token ${token}`));
    t.state.holdCheck.catch(() => {});
    await t.enter();
    const phase = t.session().phase;
    expect(phase.kind === "failed" && phase.problem).toMatchObject({
      title: "Couldn't check the changes",
      retry: true,
    });
    expect(JSON.stringify(t.store.getState().sessions)).not.toContain(token);
    t.state.holdCheck = null;
    await t.store.getState().prepare("p");
    expect(t.session().phase.kind).toBe("ready");
  });

  it("F-722 step 4 IO-17 QA-33: a push whose plan can't be read ends failed, without the error's own words", async () => {
    const t = setup();
    await t.enter();
    t.state.planFail = new Error(`boom ${token}`);
    await t.push();
    const phase = t.session().phase;
    expect(phase.kind === "failed" && phase.problem.title).toBe(
      "The push didn't start",
    );
    expect(JSON.stringify(t.store.getState().sessions)).not.toContain(token);
    expect(t.state.refs).toEqual([]);
  });

  it("F-722 step 4 UX-63: a push failure is kept when the page is entered again, until the account changes", async () => {
    const t = setup();
    await t.enter();
    t.state.fail = new GithubError("network", "offline");
    await t.push();
    const failed = t.session();
    expect(failed.phase.kind).toBe("failed");
    await t.enter();
    expect(t.session()).toBe(failed);
    t.state.epoch = 2;
    await t.enter();
    expect(t.session().phase.kind).toBe("ready");
  });

  it("F-722 step 4 IO-17: a taken name stays on the form, and a new name clears it", async () => {
    const t = setup();
    await t.enter();
    t.state.exists = true;
    t.store
      .getState()
      .edit("p", { target: "new-branch", branchName: "feature/taken" });
    await t.push();
    const phase = t.session().phase;
    expect(phase.kind === "ready" && phase.problem?.code).toBe("ref-exists");
    await t.enter();
    expect(t.session().phase).toBe(phase);
    t.store.getState().edit("p", { branchName: "feature/free" });
    const next = t.session().phase;
    expect(next.kind === "ready" && next.problem).toBeUndefined();
  });

  it("F-722 step 4 IO-17: a refused fast-forward chooses a new branch with a fresh name", async () => {
    const t = setup();
    await t.enter();
    t.store.getState().edit("p", { branchName: "old" });
    t.state.refused = true;
    await t.push();
    const s = t.session();
    expect(s.draft.target).toBe("new-branch");
    expect(s.draft.branchName).toBeNull();
    expect(s.phase.kind === "ready" && s.phase.problem?.code).toBe(
      "not-fast-forward",
    );
    expect(s.phase.kind === "ready" && s.phase.prep.preview).toBe(
      "nf-builder/2026-12-23-1",
    );
  });

  it("F-722 step 3 IO-17: the result stays when the page is entered again; Check the branch again and Close clear it", async () => {
    const t = setup();
    await t.enter();
    await t.push();
    await tick();
    await t.enter();
    expect(t.session().last).not.toBeNull();
    await t.store.getState().prepare("p");
    expect(t.session().last).toBeNull();
    t.state.pushed.clear();
    await t.sync.getState().refresh();
    await t.push();
    expect(t.session().last).not.toBeNull();
    t.store.getState().closeResult("p");
    expect(t.session().last).toBeNull();
  });

  it("F-722 step 3 IO-18: a push goes on after another project is opened, and is recorded for the first one", async () => {
    const t = setup();
    await t.enter();
    const held = gate();
    t.state.hold = held.wait;
    const running = t.push();
    await tick();
    t.state.open = "q";
    await t.sync.getState().refresh();
    t.state.events.length = 0;
    held.open();
    await running;
    await tick();
    expect(t.state.recorded).toEqual(["p"]);
    expect(t.state.events).toEqual([]);
    expect(t.session().last?.result.branch).toBe("main");
    expect(t.toasts).toEqual([
      { key: "push:p", tone: "success", text: "Pushed P to main." },
    ]);
  });

  it("F-722 IO-18: a push for a project that is no longer open doesn't start", async () => {
    const t = setup();
    await t.enter();
    t.state.open = "q";
    await t.push();
    expect(t.state.refs).toEqual([]);
    expect(t.session().phase.kind).toBe("ready");
  });

  it("F-722 step 4: a push that ends while another page shows says how in a toast", async () => {
    const failed = setup();
    await failed.enter();
    failed.state.shown = false;
    failed.state.fail = new GithubError("network", "offline");
    await failed.push();
    expect(failed.toasts).toEqual([
      {
        key: "push:p",
        tone: "error",
        text: "Couldn't push P: Couldn't reach GitHub.",
      },
    ]);

    const unrecorded = setup();
    await unrecorded.enter();
    unrecorded.state.shown = false;
    unrecorded.state.unrecorded = "Storage is full.";
    await unrecorded.push();
    expect(unrecorded.toasts).toEqual([
      {
        key: "push:p",
        tone: "error",
        text: "Pushed P, but nf-builder couldn't record it: Storage is full.",
      },
    ]);
    expect(unrecorded.session().last?.unrecorded).toBe("Storage is full.");
  });

  it("F-722 step 4 IO-17: the toast of a refused update gives the reason the page gives", async () => {
    const t = setup();
    await t.enter();
    t.state.shown = false;
    t.state.refused = true;
    await t.push();
    const phase = t.session().phase;
    const title = phase.kind === "ready" ? phase.problem?.title : "";
    expect(title).toBe("GitHub refused to update the branch");
    expect(t.toasts.map((x) => x.text)).toEqual([`Couldn't push P: ${title}.`]);
  });

  it("F-722 step 4 IO-17: an account changed during a push that fails means the branch is checked again, keeping why it failed", async () => {
    const t = setup();
    await t.enter();
    const held = gate();
    t.state.hold = held.wait;
    t.state.fail = new GithubError("network", "offline");
    const running = t.push();
    await tick();
    t.state.epoch = 2;
    const checks = t.state.checks;
    held.open();
    await running;
    expect(t.state.checks).toBe(checks + 1);
    const s = t.session();
    expect(s.phase.kind === "failed" && s.phase.problem.title).toBe(
      "Couldn't reach GitHub",
    );
    expect(s.epoch).toBe(2);
  });

  it("F-722 step 4 IO-17: a taken name isn't put back when the branch name changed while it was checked again", async () => {
    for (const edited of [true, false]) {
      const t = setup();
      await t.enter();
      t.store
        .getState()
        .edit("p", { target: "new-branch", branchName: "taken" });
      const held = gate();
      t.state.hold = held.wait;
      t.state.exists = true;
      const running = t.push();
      await tick();
      t.state.epoch = 2;
      const checking = gate();
      t.state.holdCheck = checking.wait;
      held.open();
      await tick();
      if (edited) t.store.getState().edit("p", { branchName: "free" });
      checking.open();
      await running;
      const { phase } = t.session();
      expect(phase.kind === "ready" && phase.problem?.code).toBe(
        edited ? undefined : "ref-exists",
      );
    }
  });

  it("F-722 UX-63: a check that fails keeps the last one that answered", async () => {
    const t = setup();
    await t.enter();
    const good = t.session().phase.prep;
    t.state.holdCheck = Promise.reject(new Error("offline"));
    t.state.holdCheck.catch(() => {});
    await t.store.getState().prepare("p");
    expect(t.session().phase.kind).toBe("failed");
    expect(t.session().lastGood).toEqual(good);
  });

  it("F-722 UX-63: entering a page that still shows why a push failed tells the rail what was checked", async () => {
    const t = setup();
    await t.enter();
    t.state.fail = new GithubError("network", "offline");
    await t.push();
    t.noted.length = 0;
    await t.enter();
    expect(t.noted).toEqual([["p", SHA, SHA]]);
  });

  it("F-722 step 4 IO-01: the toast names a project deleted during its push, one toast to a project", async () => {
    const t = setup();
    await t.enter();
    t.state.shown = false;
    const held = gate();
    t.state.hold = held.wait;
    t.state.unrecorded = "This project was deleted in another tab.";
    const running = t.push();
    await tick();
    t.projects.delete("p");
    held.open();
    await running;
    expect(t.toasts).toEqual([
      {
        key: "push:p",
        tone: "error",
        text: "Pushed P, but nf-builder couldn't record it: This project was deleted in another tab.",
      },
    ]);
  });

  const unreadable = [
    ["the branch", new GithubError("not-found", "Not Found"), null],
    ["the project", null, new Error("offline")],
  ] as const;

  it("F-722 UX-63 QA-33: after the account changes, no earlier account's check is kept when the next one can't read", async () => {
    for (const [, head, read] of unreadable) {
      const t = setup();
      await t.enter();
      t.store.getState().edit("p", { subject: "Mine", branchName: "typed" });
      t.state.epoch = 2;
      t.state.headFail = head;
      if (read !== null) {
        t.state.holdCheck = Promise.reject(read);
        t.state.holdCheck.catch(() => {});
      }
      await t.enter();
      expect(t.session().lastGood).toBeUndefined();
      expect(t.session().phase.prep?.check ?? null).toBeNull();
      expect(t.session().draft.subject).toBe("Mine");
      expect(t.session().draft.branchName).toBe("typed");
    }
  });

  it("F-722 UX-63: after a push, a check that can't answer doesn't show the old target", async () => {
    for (const [, head, read] of unreadable) {
      const t = setup();
      await t.enter();
      t.store
        .getState()
        .edit("p", { target: "new-branch", branchName: "feature/new" });
      const held = gate();
      t.state.hold = held.wait;
      const running = t.push();
      await tick();
      t.state.headFail = head;
      if (read !== null) {
        t.state.holdCheck = Promise.reject(read);
        t.state.holdCheck.catch(() => {});
      }
      held.open();
      await running;
      expect(t.state.created).toEqual(["feature/new"]);
      expect(t.session().lastGood).toBeUndefined();
      expect(t.session().phase.prep?.check ?? null).toBeNull();
    }
  });

  it("F-722 step 4 IO-17: when the look after a refused update throws, the old check isn't kept", async () => {
    const t = setup();
    await t.enter();
    t.state.refused = true;
    t.state.holdCheck = Promise.reject(new Error("offline"));
    t.state.holdCheck.catch(() => {});
    await t.push();
    const { phase, lastGood } = t.session();
    expect(phase.kind === "ready" && phase.problem?.code).toBe(
      "not-fast-forward",
    );
    expect(phase.prep?.check).toBeNull();
    expect(lastGood).toBeUndefined();
  });
});
