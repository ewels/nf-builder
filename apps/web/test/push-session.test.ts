import { describe, expect, it } from "vitest";
import type { PushPreparation } from "../src/github/push-flow";
import {
  canPush,
  createdName,
  liveChanges,
  NEW_SESSION,
  type PushDraft,
  type PushPhase,
  phaseProblem,
  pushForm,
} from "../src/github/push-session";
import type { ProjectMeta } from "../src/workspace/types";

const SHA = "a".repeat(40);
const source = { kind: "github", repo: "o/n", ref: "main", sha: SHA } as const;
const changes = {
  added: [],
  modified: ["main.nf"],
  deleted: [],
  managed: [],
};
const prep = (over: Partial<PushPreparation> = {}): PushPreparation => ({
  projectId: "p",
  source,
  changes,
  baselineShas: {},
  count: 1,
  adopted: false,
  check: {
    target: { kind: "branch", branch: "main" },
    head: SHA,
    branch: "main",
  },
  checkProblem: null,
  preview: "nf-builder/2026-12-23-1",
  message: "Update main.nf",
  ...over,
});
const moved = prep({
  check: {
    target: { kind: "new-branch", reason: "moved", compareBase: "main" },
    head: "b".repeat(40),
    branch: "main",
  },
});
const untouched: PushDraft = NEW_SESSION.draft;
const form = (
  draft: Partial<PushDraft> = {},
  input: Partial<Parameters<typeof pushForm>[1]> = {},
) =>
  pushForm(
    { ...untouched, ...draft },
    { changes, prep: prep(), createdName: null, ...input },
  );
const problem = {
  title: "t",
  message: "m",
  retry: false,
  signIn: false,
} as const;

describe("F-722 push session", () => {
  it("F-722 UX-63: a new session is loading with nothing edited", () => {
    expect(NEW_SESSION).toEqual({
      phase: { kind: "loading", prep: null },
      last: null,
      draft: {
        subject: null,
        description: null,
        target: null,
        branchName: null,
      },
      epoch: null,
    });
  });

  it("F-722 step 2 UX-63: an unedited message follows the changes, an edited one stays", () => {
    const two = { ...changes, modified: ["main.nf", "a.nf"] };
    expect(form().subject).toBe("Update main.nf");
    expect(form({}, { changes: two }).subject).toBe("Update 2 files");
    expect(form({}, { changes: two }).description).toBe(
      "Modified: main.nf, a.nf",
    );
    expect(form({ subject: "Mine" }, { changes: two }).subject).toBe("Mine");
    expect(form({ description: "" }, { changes: two }).description).toBe("");
    // without a live list the one the branch was checked with stands in; with neither there is no message
    expect(form({}, { changes: null }).subject).toBe("Update main.nf");
    expect(form({}, { changes: null, prep: null }).subject).toBe("");
  });

  it("F-722 F-413 UX-63: a project created with its repository starts with its own subject and the direct option", () => {
    const made = form({}, { createdName: "P" });
    expect(made.subject).toBe("Create P with nf-builder");
    expect(made.description).toBe("");
    expect(made.target).toBe("branch");
    expect(form({}, { createdName: "P", prep: moved }).target).toBe(
      "new-branch",
    );
  });

  it("F-722 IO-17: the target defaults as before and the direct option gives way when the branch can't be fast-forwarded", () => {
    expect(form().target).toBe("new-branch");
    expect(
      form({}, { prep: prep({ source: { ...source, pushed: true } }) }).target,
    ).toBe("branch");
    expect(form({ target: "branch" }).target).toBe("branch");
    expect(form({ target: "branch" }, { prep: moved }).target).toBe(
      "new-branch",
    );
    expect(form().branchName).toBe("nf-builder/2026-12-23-1");
    expect(form({ branchName: "feature/x" }).branchName).toBe("feature/x");
    expect(form({}, { prep: null }).branchName).toBe("");
  });

  it("F-722 F-413: createdName is the name of a project created here until its first push", () => {
    const meta = { id: "p", name: "P", source } as unknown as ProjectMeta;
    const made = new Set(["p"]);
    expect(createdName(made, meta)).toBe("P");
    expect(createdName(new Set(), meta)).toBeNull();
    expect(createdName(made, null)).toBeNull();
    expect(
      createdName(made, { ...meta, source: { ...source, pushed: true } }),
    ).toBeNull();
  });

  it("F-722 UX-63: the live list and count win over the checked ones", () => {
    const live = { ...changes, modified: ["a.nf", "b.nf"] };
    const ok = {
      kind: "ok" as const,
      source,
      changes: live,
      baselineShas: {},
      count: 2,
    };
    expect(liveChanges({ current: ok, currentId: "p" }, "p", prep())).toEqual({
      changes: live,
      count: 2,
    });
    // another project's read, or none, leaves what the check saw
    for (const sync of [
      { current: ok, currentId: "q" },
      { current: null, currentId: null },
    ])
      expect(liveChanges(sync, "p", prep())).toEqual({ changes, count: 1 });
    // nothing left (undone, or just pushed): the message still comes from the checked list
    const none = {
      ...ok,
      changes: { added: [], modified: [], deleted: [], managed: [] },
      count: 0,
    };
    expect(liveChanges({ current: none, currentId: "p" }, "p", prep())).toEqual(
      { changes, count: 0 },
    );
  });

  it("F-722 IO-17: canPush needs a checked branch, a change, a subject and a choice that works", () => {
    const ready: PushPhase = { kind: "ready", prep: prep() };
    expect(canPush(ready, form(), 1)).toBe(true);
    expect(canPush({ kind: "failed", prep: prep(), problem }, form(), 1)).toBe(
      true,
    );
    expect(canPush({ kind: "failed", prep: null, problem }, form(), 1)).toBe(
      false,
    );
    expect(canPush({ kind: "loading", prep: prep() }, form(), 1)).toBe(false);
    expect(
      canPush(
        { kind: "pushing", prep: prep(), step: "blobs", done: 0, total: 1 },
        form(),
        1,
      ),
    ).toBe(false);
    expect(
      canPush({ kind: "ready", prep: prep({ check: null }) }, form(), 1),
    ).toBe(false);
    expect(canPush(ready, form(), 0)).toBe(false);
    expect(canPush(ready, form({ subject: "  " }), 1)).toBe(false);
    expect(canPush(ready, form({ branchName: "a b" }), 1)).toBe(false);
  });

  it("F-722 UX-63: the problem shown is the failure, else the last push's, else the check's", () => {
    const check = { ...problem, title: "check" };
    expect(phaseProblem({ kind: "failed", prep: null, problem })).toBe(problem);
    expect(phaseProblem({ kind: "ready", prep: prep(), problem })).toBe(
      problem,
    );
    expect(
      phaseProblem({ kind: "ready", prep: prep({ checkProblem: check }) }),
    ).toBe(check);
    expect(phaseProblem({ kind: "loading", prep: null })).toBeNull();
  });
});
