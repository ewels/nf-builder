import {
  type BaselineEntry,
  type ChangeList,
  gitBlobSha,
} from "@nf-builder/sources";
import { createGithubClient } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";
import {
  createFakeRemote,
  type FakeRemote,
} from "../../../packages/sources/test/fixtures/github/fake-remote";
import { defaultCommitMessage } from "../src/github/commit-message";
import {
  branchOptionProblem,
  canFastForward,
  choiceProblem,
  defaultTarget,
  type PushChoice,
  preparePush,
  runPush,
} from "../src/github/push-flow";
import type {
  GithubSource,
  ProjectChanges,
  PushPlan,
  WorkspaceApi,
} from "../src/workspace/types";

const TOKEN = "f409-flow-token";
const noChanges: ChangeList = {
  added: [],
  modified: [],
  deleted: [],
  managed: [],
};
const BRANCH: PushChoice = { kind: "branch" };
const FILES = { "main.nf": { text: "a\n" }, "old.nf": { text: "b\n" } };

async function setup(
  over: {
    changes?: ProjectChanges[];
    recordFails?: boolean;
    token?: string;
    ref?: string | null;
    pushed?: boolean;
  } = {},
) {
  const remote: FakeRemote = createFakeRemote({ repo: "o/n", files: FILES });
  const source: GithubSource = {
    kind: "github",
    repo: "o/n",
    ref: over.ref === undefined ? "main" : over.ref,
    sha: remote.initialCommit,
    ...(over.pushed ? { pushed: true } : {}),
  };
  const changes: ChangeList = { ...noChanges, modified: ["main.nf"] };
  const queue = over.changes ?? [
    { kind: "ok", source, changes, baselineShas: {}, count: 1 },
  ];
  const plan: PushPlan = {
    ok: true,
    source,
    changes,
    files: [
      {
        path: "main.nf",
        mode: "100644",
        sha: await gitBlobSha(new TextEncoder().encode("a2\n")),
        text: "a2\n",
      },
    ],
    deleted: ["old.nf"],
    deletedFiles: [{ path: "old.nf", mode: "100644" }],
  };
  const recorded: unknown[] = [];
  const workspace = {
    changes: vi.fn(
      async () =>
        (queue.length > 1 ? queue.shift() : queue[0]) as ProjectChanges,
    ),
    adoptBaseline: vi.fn(
      async (_id: string, _sha: string, _e: readonly BaselineEntry[]) =>
        ({
          kind: "ok",
          source,
          changes,
          baselineShas: {},
          count: 1,
        }) as ProjectChanges,
    ),
    pushPlan: vi.fn(async () => plan),
    recordPush: vi.fn(async (_id: string, push: unknown) => {
      if (over.recordFails) throw new Error("Storage is full.");
      recorded.push(push);
      return { id: "p" } as never;
    }),
  } as unknown as WorkspaceApi;
  const client = createGithubClient({
    fetch: remote.fetchFor(),
    token: over.token ?? TOKEN,
  });
  const noted: unknown[] = [];
  const deps = {
    workspace: () => workspace,
    client: () => client,
    now: () => new Date(2026, 11, 16),
    noteRemote: (...a: unknown[]) => noted.push(a),
  };
  return { remote, source, workspace, deps, recorded, noted, plan };
}

describe("F-409 push flow", () => {
  it("F-409 step 1 IO-17 IO-18: runPush pushes the plan and records {from, sha, ref, written, deleted}", async () => {
    const t = await setup();
    const prep = await preparePush(t.deps, "p");
    expect(prep.check?.target).toEqual({ kind: "branch", branch: "main" });
    expect(defaultCommitMessage(prep.changes)).toBe("Update main.nf");
    const progress: string[] = [];
    const out = await runPush(t.deps, prep, "  Edit it  ", BRANCH, {
      onProgress: (step) => progress.push(step),
    });
    expect(out.kind).toBe("pushed");
    if (out.kind !== "pushed") return;
    expect(t.remote.headOf("main")).toBe(out.result.commit);
    expect(t.remote.messageOf(out.result.commit)).toBe("Edit it");
    expect(t.remote.parentsOf(out.result.commit)).toEqual([t.source.sha]);
    expect(t.recorded).toEqual([
      {
        from: t.source.sha,
        sha: out.result.commit,
        ref: "main",
        written: [
          {
            path: "main.nf",
            sha: await gitBlobSha(new TextEncoder().encode("a2\n")),
            mode: "100644",
          },
        ],
        deleted: ["old.nf"],
      },
    ]);
    expect(progress).toContain("ref");
  });

  it("F-409 step 3 IO-18: on every failure runPush never calls recordPush and returns the problem", async () => {
    const bad = await setup();
    const prep = await preparePush(bad.deps, "p");
    // GitHub refuses the token: nothing is recorded
    const out = await runPush(
      {
        ...bad.deps,
        client: () =>
          createGithubClient({
            fetch: async () => new Response("{}", { status: 401 }),
            token: TOKEN,
          }),
      },
      prep,
      "m",
      BRANCH,
      {},
    );
    expect(out.kind).toBe("failed");
    expect(bad.recorded).toEqual([]);
    expect(bad.workspace.recordPush).not.toHaveBeenCalled();
    const network = await setup();
    const p2 = await preparePush(network.deps, "p");
    const down = {
      ...network.deps,
      client: () =>
        createGithubClient({
          fetch: async () => {
            throw new TypeError("offline");
          },
          token: TOKEN,
        }),
    };
    const out2 = await runPush(down, p2, "m", BRANCH, {});
    expect(out2.kind).toBe("failed");
    if (out2.kind === "failed") {
      expect(out2.problem.title).toBe("Couldn't reach GitHub");
      expect(JSON.stringify(out2)).not.toContain(TOKEN);
    }
    expect(network.workspace.recordPush).not.toHaveBeenCalled();
  });

  it("F-722 UX-63: a project that moved since the branch was checked says to check it again, and pushes nothing", async () => {
    const t = await setup();
    const prep = await preparePush(t.deps, "p");
    const out = await runPush(
      t.deps,
      { ...prep, source: { ...prep.source, sha: "f".repeat(40) } },
      "m",
      BRANCH,
      {},
    );
    expect(out.kind === "failed" && out.problem.message).toBe(
      "This project was updated since the branch was checked. Choose Check the branch again. Nothing was pushed.",
    );
    expect(t.workspace.recordPush).not.toHaveBeenCalled();
  });

  it("F-409 IO-18: a push that succeeds remotely but fails to record returns pushed-unrecorded with the links", async () => {
    const t = await setup({ recordFails: true });
    const prep = await preparePush(t.deps, "p");
    const out = await runPush(t.deps, prep, "m", BRANCH, {});
    expect(out.kind).toBe("pushed-unrecorded");
    if (out.kind === "pushed-unrecorded") {
      expect(out.reason).toContain("Storage is full.");
      expect(out.result.commitUrl).toContain(out.result.commit);
    }
  });

  it("F-408 ADR-0114: preparePush on a legacy project lists the tree at source.sha, adopts and reports adopted", async () => {
    const t = await setup();
    (t.workspace.changes as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      kind: "no-baseline",
      source: t.source,
    });
    const tree = Object.keys(FILES).map((path) => ({
      path,
      mode: "100644",
      type: "blob" as const,
      sha: "1".repeat(40),
      size: 1,
    }));
    const client = createGithubClient({
      fetch: t.remote.fetchFor(),
      token: TOKEN,
    });
    const prep = await preparePush(
      { ...t.deps, client: () => ({ ...client, listTree: async () => tree }) },
      "p",
    );
    expect(prep.adopted).toBe(true);
    expect(t.workspace.adoptBaseline).toHaveBeenCalledTimes(1);
    const call = (t.workspace.adoptBaseline as ReturnType<typeof vi.fn>).mock
      .calls[0] as [string, string, BaselineEntry[]];
    expect(call[1]).toBe(t.source.sha);
    expect(call[2].map((e) => e.path).sort()).toEqual(["main.nf", "old.nf"]);
  });

  it("F-410 UX-63: preparePush notes the head, so the control shows Branch moved", async () => {
    const t = await setup();
    t.remote.moveBranch("main");
    const prep = await preparePush(t.deps, "p");
    expect(prep.check?.target.kind).toBe("new-branch");
    expect(t.noted).toEqual([["p", t.source.sha, t.remote.headOf("main")]]);
  });

  it("F-409 IO-17: preparePush always prefills the first free nf-builder/<date>-<n> name; a never-pushed project defaults to a new branch even when the branch can be fast-forwarded", async () => {
    const same = await setup();
    const ok = await preparePush(same.deps, "p");
    expect(ok.preview).toBe("nf-builder/2026-12-16-1");
    expect(canFastForward(ok)).toBe(true);
    expect(defaultTarget(ok)).toBe("new-branch");
    expect(branchOptionProblem(ok)).toBeNull();
    const t = await setup();
    t.remote.moveBranch("main");
    t.remote.addBranch("nf-builder/2026-12-16-1");
    const moved = await preparePush(t.deps, "p");
    expect(moved.preview).toBe("nf-builder/2026-12-16-2");
    expect(defaultTarget(moved)).toBe("new-branch");
    expect(branchOptionProblem(moved)).toBe(
      "main has changed on GitHub since this project was imported or last pushed, so it can't be updated without a merge. Push to a new branch and open a pull request instead.",
    );
    const tag = await setup({ ref: "v1" });
    tag.remote.addTag("v1");
    const tagged = await preparePush(tag.deps, "p");
    expect(branchOptionProblem(tagged)).toBe(
      "This project was imported at a tag or commit, so it has no branch to update.",
    );
    const gone = await setup({ ref: "deleted" });
    expect(branchOptionProblem(await preparePush(gone.deps, "p"))).toBe(
      "deleted no longer exists on GitHub.",
    );
  });

  it("F-409 IO-17 UX-63: a project nf-builder has pushed defaults to its branch when it can be fast-forwarded, and to a new branch (branch option unavailable) when it moved", async () => {
    const t = await setup({ pushed: true, ref: "nf-builder/2026-12-16-1" });
    t.remote.addBranch("nf-builder/2026-12-16-1", t.source.sha);
    const ok = await preparePush(t.deps, "p");
    expect(canFastForward(ok)).toBe(true);
    expect(defaultTarget(ok)).toBe("branch");
    const moved = await setup({ pushed: true });
    moved.remote.moveBranch("main");
    const stale = await preparePush(moved.deps, "p");
    expect(canFastForward(stale)).toBe(false);
    expect(defaultTarget(stale)).toBe("new-branch");
  });

  it("F-409 IO-17: choiceProblem refuses the disabled branch, an invalid name and the imported branch's name", async () => {
    const t = await setup();
    const ok = await preparePush(t.deps, "p");
    expect(choiceProblem(ok, BRANCH)).toBeNull();
    expect(
      choiceProblem(ok, { kind: "new-branch", name: "feature/x" }),
    ).toBeNull();
    expect(choiceProblem(ok, { kind: "new-branch", name: "" })).toBe(
      "Enter a branch name.",
    );
    expect(choiceProblem(ok, { kind: "new-branch", name: "main" })).toContain(
      "imported branch",
    );
    t.remote.moveBranch("main");
    const moved = await preparePush(t.deps, "p");
    expect(choiceProblem(moved, BRANCH)).toContain("has changed on GitHub");
  });

  it("F-409 IO-17: choosing New branch with the fast-forward possible pushes only the new ref, records it as the project's ref and leaves main alone", async () => {
    const t = await setup();
    const prep = await preparePush(t.deps, "p");
    const out = await runPush(
      t.deps,
      prep,
      "m",
      {
        kind: "new-branch",
        name: "feature/my-edits",
      },
      {},
    );
    expect(out.kind).toBe("pushed");
    if (out.kind !== "pushed") return;
    expect(out.result).toMatchObject({
      branch: "feature/my-edits",
      created: true,
      compareUrl:
        "https://github.com/o/n/compare/main...feature/my-edits?expand=1",
    });
    expect(t.remote.headOf("main")).toBe(t.source.sha);
    expect(t.remote.headOf("feature/my-edits")).toBe(out.result.commit);
    expect(t.recorded).toMatchObject([{ ref: "feature/my-edits" }]);
  });

  it("F-409 IO-17: a refused fast-forward fails with not-fast-forward naming the branch, records nothing and creates no ref; an existing name fails with ref-exists naming it", async () => {
    const t = await setup();
    const prep = await preparePush(t.deps, "p");
    t.remote.moveBranch("main");
    const refused = await runPush(t.deps, prep, "m", BRANCH, {});
    expect(refused).toMatchObject({
      kind: "failed",
      problem: {
        code: "not-fast-forward",
        message:
          "main changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.",
      },
    });
    expect(t.remote.branches()).toEqual(["main"]);
    t.remote.addBranch("taken");
    const exists = await runPush(
      t.deps,
      prep,
      "m",
      {
        kind: "new-branch",
        name: "taken",
      },
      {},
    );
    expect(exists).toMatchObject({
      kind: "failed",
      problem: {
        code: "ref-exists",
        message:
          "A branch named taken already exists on GitHub. Choose another name.",
      },
    });
    expect(t.workspace.recordPush).not.toHaveBeenCalled();
  });

  it("F-409 UX-63 IO-15: a head that can't be read leaves check null with the reason, and signed out says to sign in", async () => {
    const t = await setup();
    const signedOut = {
      ...t.deps,
      client: () =>
        createGithubClient({
          fetch: async () => new Response("{}", { status: 404 }),
        }),
    };
    const prep = await preparePush(signedOut, "p");
    expect(prep.check).toBeNull();
    expect(prep.checkProblem?.signIn).toBe(true);
    expect(prep.checkProblem?.message).toContain("Sign in");
  });
});
