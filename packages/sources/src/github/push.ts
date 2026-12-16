// Commit and push (F-409, IO-17, ADR 0113 point 5, ADR 0117): pure orchestration over a GithubClient. Nothing local is touched here.
import {
  type BaselineMode,
  type PushFile,
  storedBytes,
} from "../baseline/baseline.ts";
import type { GithubClient } from "./client.ts";
import { GithubError } from "./errors.ts";
import type { RepoRef } from "./repo.ts";
import { webCommitUrl, webCompareUrl } from "./urls.ts";

export type { PushFile };

export type PushTarget =
  | { readonly kind: "branch"; readonly branch: string }
  | {
      readonly kind: "new-branch";
      readonly reason: "moved" | "not-a-branch" | "branch-gone";
      readonly compareBase: string;
    };

/** Where a push goes, chosen by the user (F-409, IO-17): never decided silently. */
export type PushDestination =
  | { readonly kind: "branch"; readonly branch: string }
  | {
      readonly kind: "new-branch";
      readonly branch: string;
      readonly compareBase: string;
    };

export interface PushCheck {
  readonly target: PushTarget;
  /** The branch head now, or null for a tag or commit import or a deleted branch. */
  readonly head: string | null;
  /** `source.ref`, or the default branch when the ref is null; null for a tag or commit import. */
  readonly branch: string | null;
}

/** ADR 0113 point 5.1: reads the branch head and compares it with `source.sha`. A 40-hex ref is a commit, never a branch. */
export async function checkTarget(
  client: GithubClient,
  repo: RepoRef,
  source: { readonly ref: string | null; readonly sha: string },
  signal?: AbortSignal,
): Promise<PushCheck> {
  const defaultBranch = async () =>
    (await client.repository(repo, signal)).defaultBranch;
  if (source.ref !== null && /^[0-9a-f]{40}$/.test(source.ref))
    return {
      target: {
        kind: "new-branch",
        reason: "not-a-branch",
        compareBase: await defaultBranch(),
      },
      head: null,
      branch: null,
    };
  const branch = source.ref ?? (await defaultBranch());
  const head = await client.branchHead(repo, branch, signal);
  if (head === null) {
    // a ref that is no branch is a tag if one exists; otherwise the branch was deleted
    const tag =
      source.ref !== null && (await client.tagExists(repo, source.ref, signal));
    return {
      target: {
        kind: "new-branch",
        reason: tag ? "not-a-branch" : "branch-gone",
        compareBase: source.ref === null ? branch : await defaultBranch(),
      },
      head: null,
      branch: source.ref === null || !tag ? branch : null,
    };
  }
  if (head === source.sha)
    return { target: { kind: "branch", branch }, head, branch };
  return {
    target: { kind: "new-branch", reason: "moved", compareBase: branch },
    head,
    branch,
  };
}

export interface PushRequest {
  readonly repo: RepoRef;
  readonly repoSlug: string;
  /** `source.sha`. */
  readonly base: string;
  /** A fast-forward of the imported branch, or a new branch with the name the user chose. */
  readonly target: PushDestination;
  /** Added and modified, managed included. */
  readonly files: readonly PushFile[];
  /** Baseline paths only, with their baseline modes. */
  readonly deleted: readonly {
    readonly path: string;
    readonly mode: BaselineMode;
  }[];
  readonly message: string;
}

export type PushStep = "blobs" | "tree" | "commit" | "ref";

export interface PushResult {
  readonly commit: string;
  readonly branch: string;
  /** A new branch was created. */
  readonly created: boolean;
  readonly commitUrl: string;
  /** Set when `created`. */
  readonly compareUrl: string | null;
}

export interface PushOptions {
  readonly signal?: AbortSignal;
  /** Waits out a retry-after; default setTimeout. */
  readonly sleep?: (ms: number) => Promise<void>;
  onProgress?(step: PushStep, done: number, total: number): void;
}

/**
 * ADR 0117 point 4: more write requests than this are refused (GitHub allows 500 content-generating requests an hour).
 * It counts the files plus 3 (tree, commit, ref).
 */
const MAX_WRITE_REQUESTS = 400;
const MAX_RETRY_AFTER_SECONDS = 120;

const pad = (n: number) => String(n).padStart(2, "0");
const datePart = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "nf-builder/2026-12-16-3"; the local calendar date. */
export const branchName = (date: Date, n: number): string =>
  `nf-builder/${datePart(date)}-${n}`;

/** The smallest n >= 1 whose name isn't taken. */
export function firstFreeBranch(taken: readonly string[], date: Date): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(branchName(date, n))) n += 1;
  return branchName(date, n);
}

/**
 * Why `name` can't be a new branch name, else null. The `git check-ref-format` basics, plus: it isn't the imported branch (that is the
 * other option in the dialog).
 */
export function branchNameProblem(
  name: string,
  importedBranch: string | null,
): string | null {
  if (name === "") return "Enter a branch name.";
  if (importedBranch !== null && name === importedBranch)
    return `That is the imported branch. Choose "${importedBranch}" above to update it, or enter a different name.`;
  const bad = (reason: string) => `A branch name can't ${reason}.`;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this rejects
  if (/[\u0000-\u0020\u007f]/.test(name))
    return bad("contain spaces or control characters");
  if (/[~^:?*[\\]/.test(name)) return bad("contain any of ~ ^ : ? * [ or \\");
  if (name.includes("..")) return bad("contain ..");
  if (name.includes("@{")) return bad("contain @{");
  if (name === "@") return bad("be @");
  if (name.startsWith("-")) return bad("start with -");
  if (name.startsWith("/") || name.endsWith("/") || name.includes("//"))
    return bad("start or end with /, or contain //");
  if (name.endsWith(".")) return bad("end with a dot");
  if (name === "HEAD") return bad("be HEAD");
  if (name.split("/").some((part) => part.endsWith(".lock")))
    return bad("have a part that ends with .lock");
  if (name.split("/").some((part) => part.startsWith(".")))
    return bad("have a part that starts with a dot");
  return null;
}

export const isWorkflowPath = (p: string) => p.startsWith(".github/workflows/");

const aborted = () =>
  new GithubError("aborted", "Cancelled.", {
    host: "api",
    authenticated: true,
  });

/** ADR 0113 points 5.2 to 5.5, ADR 0117. Throws GithubError. */
export async function pushChanges(
  client: GithubClient,
  req: PushRequest,
  o: PushOptions = {},
): Promise<PushResult> {
  const { repo } = req;
  const sleep =
    o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const progress = o.onProgress;
  const touchesWorkflows = [
    ...req.files.map((f) => f.path),
    ...req.deleted.map((d) => d.path),
  ].some(isWorkflowPath);
  if (req.files.length + 3 > MAX_WRITE_REQUESTS)
    throw new GithubError(
      "rejected",
      "This push needs more requests than GitHub allows in a short time. Push fewer files at a time, or use git.",
      { authenticated: true },
    );
  const check_ = () => {
    if (o.signal?.aborted === true) throw aborted();
  };
  /** One write; a rate limit with a retry-after is waited out once. */
  async function write<T>(run: () => Promise<T>): Promise<T> {
    check_();
    try {
      return await run();
    } catch (error) {
      if (
        error instanceof GithubError &&
        (error.kind === "rate-limited" || error.kind === "refused") &&
        error.retryAfterSeconds !== null &&
        error.retryAfterSeconds <= MAX_RETRY_AFTER_SECONDS
      ) {
        await sleep(error.retryAfterSeconds * 1000);
        check_();
        return run();
      }
      throw error;
    }
  }

  // 1. blobs, one at a time
  progress?.("blobs", 0, req.files.length);
  let done = 0;
  for (const file of req.files) {
    const sha = await write(() =>
      client.createBlob(repo, storedBytes(file), o.signal),
    );
    if (sha !== file.sha)
      throw new GithubError(
        "unexpected",
        `GitHub stored ${file.path} differently. Nothing was pushed.`,
        { authenticated: true },
      );
    done += 1;
    progress?.("blobs", done, req.files.length);
  }

  // 2. tree
  progress?.("tree", 0, 1);
  const baseTree = await write(() =>
    client.commitTree(repo, req.base, o.signal),
  );
  const tree = await write(() =>
    client.createTree(
      repo,
      baseTree,
      [
        ...req.files.map((f) => ({
          path: f.path,
          mode: f.mode,
          type: "blob" as const,
          sha: f.sha,
        })),
        ...req.deleted.map(({ path, mode }) => ({
          path,
          mode,
          type: "blob" as const,
          sha: null,
        })),
      ],
      o.signal,
    ),
  );
  progress?.("tree", 1, 1);

  // 3. commit
  progress?.("commit", 0, 1);
  const commit = await write(() =>
    client.createCommit(
      repo,
      { message: req.message, tree, parents: [req.base] },
      o.signal,
    ),
  );
  progress?.("commit", 1, 1);

  // 4. ref
  progress?.("ref", 0, 1);
  const refStep = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await write(run);
    } catch (error) {
      if (
        touchesWorkflows &&
        error instanceof GithubError &&
        (error.kind === "no-write-access" || error.kind === "rejected") &&
        error.status !== null &&
        [403, 404, 422].includes(error.status)
      )
        throw new GithubError(
          "workflow-permission",
          "The token needs the Workflows permission.",
          { host: "api", status: error.status, authenticated: true },
        );
      throw error;
    }
  };
  const finish = (
    branch: string,
    created: boolean,
    compareBase: string | null,
  ): PushResult => {
    progress?.("ref", 1, 1);
    return {
      commit: commit.sha,
      branch,
      created,
      commitUrl: webCommitUrl(req.repoSlug, commit.sha),
      compareUrl:
        created && compareBase !== null
          ? webCompareUrl(req.repoSlug, compareBase, branch)
          : null,
    };
  };

  const target = req.target;
  if (target.kind === "branch") {
    const moved = await refStep(() =>
      client.updateBranch(repo, target.branch, commit.sha, o.signal),
    );
    if (moved === "updated") return finish(target.branch, false, null);
    // no fallback: the user picks a new branch (F-409)
    throw new GithubError(
      "not-fast-forward",
      `${target.branch} changed on GitHub while pushing.`,
      { host: "api", status: 422, authenticated: true },
    );
  }
  const made = await refStep(() =>
    client.createBranch(repo, target.branch, commit.sha, o.signal),
  );
  if (made === "created")
    return finish(target.branch, true, target.compareBase);
  throw new GithubError(
    "ref-exists",
    `A branch named ${target.branch} already exists.`,
    { host: "api", status: 422, authenticated: true },
  );
}
