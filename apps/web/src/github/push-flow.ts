// The steps behind the Commit and push dialog (F-409, IO-17, IO-18): prepare (changes, baseline for a legacy project, head check),
// then push and record. No React; the dialog host drives it.
import { baselineFromTree, type ChangeList } from "@nf-builder/sources";
import {
  branchNameProblem,
  checkTarget,
  firstFreeBranch,
  type GithubClient,
  GithubError,
  isWorkflowPath,
  type PushCheck,
  type PushResult,
  type PushStep,
  parseRepoInput,
  pushChanges,
} from "@nf-builder/sources/github";
import type {
  GithubSource,
  ProjectMeta,
  WorkspaceApi,
} from "../workspace/types";
import { defaultCommitMessage } from "./commit-message";
import { type PushProblem, pushProblem } from "./push-messages";

export interface PushFlowDeps {
  workspace(): WorkspaceApi;
  client(): GithubClient;
  now(): Date;
  /** True in a Studio, where the token isn't the user's to replace. */
  studio?(): boolean;
  /** Tells the sync store what the head check found (F-410). */
  noteRemote?(projectId: string, sourceSha: string, head: string | null): void;
}

export interface PushPreparation {
  readonly projectId: string;
  readonly source: GithubSource;
  readonly changes: ChangeList;
  /** The baseline blob SHA of each modified and deleted path (F-411). */
  readonly baselineShas: Readonly<Record<string, string>>;
  readonly count: number;
  /** A baseline was just built from source.sha for a legacy project: files deleted before nf-builder tracked changes are missing. */
  readonly adopted: boolean;
  /** Null when the head couldn't be read (signed out on a private repository, or offline): push stays disabled with the reason. */
  readonly check: PushCheck | null;
  readonly checkProblem: PushProblem | null;
  /** The first free "nf-builder/<date>-<n>" name now: what the New branch field starts with. */
  readonly preview: string;
  readonly message: string;
}

const repoOf = (source: GithubSource) => {
  const parsed = parseRepoInput(source.repo, "");
  if ("error" in parsed)
    throw new Error("This project's GitHub repository name isn't valid.");
  return parsed.repo;
};

const touchesWorkflows = (paths: readonly string[]): boolean =>
  paths.some(isWorkflowPath);

/** Why the head couldn't be read, in words that fit a check rather than a push. */
function checkProblem(error: unknown, client: GithubClient): PushProblem {
  if (error instanceof GithubError && error.kind === "network")
    return pushProblem(error, {
      repo: "",
      touchesWorkflows: false,
      studio: false,
    });
  if (!client.authenticated)
    return {
      title: "Sign in to check the branch",
      message:
        "GitHub can't show this repository's branch without a token. Sign in to GitHub to push.",
      retry: false,
      signIn: true,
    };
  return {
    title: "Couldn't check the branch on GitHub",
    message: "Try again. Nothing was pushed.",
    retry: true,
    signIn: false,
  };
}

/** Where the user chose to push (F-409, IO-17): the imported branch, or a new branch with this name. */
export type PushChoice =
  | { readonly kind: "branch" }
  | { readonly kind: "new-branch"; readonly name: string };

/** The first free "nf-builder/<local date>-<n>" name; a failed lookup gives "-1". */
export async function freeBranchName(
  deps: PushFlowDeps,
  source: GithubSource,
  signal?: AbortSignal,
): Promise<string> {
  const date = deps.now();
  const day = firstFreeBranch([], date).replace(/-1$/, "-");
  const taken = await deps
    .client()
    .branchesWithPrefix(repoOf(source), day, signal)
    .catch(() => []);
  return firstFreeBranch(taken, date);
}

/** The imported branch can be fast-forwarded. */
export const canFastForward = (prep: PushPreparation): boolean =>
  prep.check?.target.kind === "branch";

/** Why the imported branch can't be pushed to, else null. */
export function branchOptionProblem(prep: PushPreparation): string | null {
  const target = prep.check?.target;
  if (target === undefined || target.kind === "branch") return null;
  const branch = prep.check?.branch ?? "The branch";
  switch (target.reason) {
    case "moved":
      return `${target.compareBase} has changed on GitHub since this project was imported or last pushed, so it can't be updated without a merge. Push to a new branch and open a pull request instead.`;
    case "branch-gone":
      return `${branch} no longer exists on GitHub.`;
    case "not-a-branch":
      return "This project was imported at a tag or commit, so it has no branch to update.";
  }
}

/** The imported branch's name when there is one: a new branch can't take it. */
export const importedBranch = (prep: PushPreparation): string | null =>
  prep.check?.branch ?? null;

/** Why the choice can't be pushed, else null. */
export function choiceProblem(
  prep: PushPreparation,
  choice: PushChoice,
): string | null {
  if (choice.kind === "branch")
    return canFastForward(prep) ? null : (branchOptionProblem(prep) ?? "");
  return branchNameProblem(choice.name, importedBranch(prep));
}

/**
 * Like GitHub's Commit changes dialog (F-409): the first push from nf-builder defaults to a new branch, so a pull request is the
 * natural next step; once nf-builder has pushed the project, later pushes default to the branch it last pushed to, when that can be
 * fast-forwarded, so the user doesn't get a new branch for every commit.
 */
export const defaultTarget = (
  prep: PushPreparation,
): "branch" | "new-branch" =>
  prep.source.pushed === true && canFastForward(prep) ? "branch" : "new-branch";

export async function preparePush(
  deps: PushFlowDeps,
  projectId: string,
  signal?: AbortSignal,
): Promise<PushPreparation> {
  const workspace = deps.workspace();
  const client = deps.client();
  let result = await workspace.changes(projectId);
  let adopted = false;
  if (result.kind === "no-baseline") {
    const repo = repoOf(result.source);
    const entries = await client.listTree(repo, result.source.sha, signal);
    result = await workspace.adoptBaseline(
      projectId,
      result.source.sha,
      baselineFromTree(
        entries,
        entries.filter((e) => e.type === "blob").map((e) => e.path),
      ),
    );
    adopted = true;
  }
  if (result.kind !== "ok")
    throw new Error("This project isn't linked to a GitHub repository.");
  const { source, changes, baselineShas } = result;
  let check: PushCheck | null = null;
  let problem: PushProblem | null = null;
  try {
    check = await checkTarget(client, repoOf(source), source, signal);
    deps.noteRemote?.(projectId, source.sha, check.head);
  } catch (error) {
    problem = checkProblem(error, client);
  }
  const preview = await freeBranchName(deps, source, signal);
  return {
    projectId,
    source,
    changes,
    baselineShas,
    count: result.count,
    adopted,
    check,
    checkProblem: problem,
    preview,
    message: defaultCommitMessage(changes),
  };
}

export type PushOutcome =
  | {
      readonly kind: "pushed";
      readonly result: PushResult;
      readonly meta: ProjectMeta;
    }
  /** GitHub took the push but nf-builder couldn't record it (ADR 0118 point 8). */
  | {
      readonly kind: "pushed-unrecorded";
      readonly result: PushResult;
      readonly reason: string;
    }
  | { readonly kind: "failed"; readonly problem: PushProblem };

export async function runPush(
  deps: PushFlowDeps,
  prep: PushPreparation,
  message: string,
  choice: PushChoice,
  o: {
    signal?: AbortSignal;
    onProgress?(step: PushStep, done: number, total: number): void;
  },
): Promise<PushOutcome> {
  const workspace = deps.workspace();
  const { source } = prep;
  const studio = deps.studio?.() ?? false;
  const fail = (title: string, text: string): PushOutcome => ({
    kind: "failed",
    problem: { title, message: text, retry: false, signIn: false },
  });
  if (prep.check === null)
    return fail(
      "The branch hasn't been checked",
      "Check the branch first, then push.",
    );
  const problem = choiceProblem(prep, choice);
  if (problem !== null)
    return fail(
      "That branch can't be pushed to",
      `${problem === "" ? "Choose a branch." : problem} Nothing was pushed.`,
    );
  const plan = await workspace.pushPlan(prep.projectId);
  if (!plan.ok)
    return fail("The push didn't start", `${plan.message} Nothing was pushed.`);
  if (plan.source.sha !== source.sha)
    return fail(
      "The project changed",
      "This project was updated since the branch was checked. Choose Check the branch again. Nothing was pushed.",
    );
  let result: PushResult;
  try {
    result = await pushChanges(
      deps.client(),
      {
        repo: repoOf(source),
        repoSlug: source.repo,
        base: source.sha,
        target:
          choice.kind === "branch"
            ? { kind: "branch", branch: prep.check.branch ?? "" }
            : {
                kind: "new-branch",
                branch: choice.name,
                compareBase:
                  prep.check.target.kind === "branch"
                    ? prep.check.target.branch
                    : prep.check.target.compareBase,
              },
        files: plan.files,
        deleted: plan.deletedFiles,
        message: message.trim(),
      },
      { signal: o.signal, onProgress: o.onProgress },
    );
  } catch (error) {
    return {
      kind: "failed",
      problem: pushProblem(error, {
        repo: source.repo,
        touchesWorkflows: touchesWorkflows([
          ...plan.files.map((f) => f.path),
          ...plan.deleted,
        ]),
        studio,
        branch:
          choice.kind === "branch" ? (prep.check.branch ?? "") : choice.name,
      }),
    };
  }
  try {
    const meta = await workspace.recordPush(prep.projectId, {
      from: source.sha,
      sha: result.commit,
      ref: result.branch,
      written: plan.files.map((f) => ({
        path: f.path,
        sha: f.sha,
        mode: f.mode,
      })),
      deleted: plan.deleted,
    });
    return { kind: "pushed", result, meta };
  } catch (error) {
    return {
      kind: "pushed-unrecorded",
      result,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
