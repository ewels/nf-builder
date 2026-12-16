import type { CreatedRepository, GithubClient, TreeEntry } from "./client.ts";
import { GithubError } from "./errors.ts";
import { isOwner, isRepoName, type RepoRef } from "./repo.ts";

/** "Untitled project" -> "Untitled-project": runs of characters GitHub doesn't allow become "-", trimmed of "-" and ".", at most 100; "" when nothing is left. */
export function repoNameFor(projectName: string): string {
  const name = projectName
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+/, "")
    .slice(0, 100)
    .replace(/[-.]+$/, "");
  return isRepoName(name) ? name : "";
}

/** Why `name` can't be a repository name, else null. */
export function repoNameProblem(name: string): string | null {
  if (name === "") return "Enter a repository name.";
  if (name.length > 100) return "A repository name has at most 100 characters.";
  if (name === "." || name === "..")
    return "A repository name can't be . or ..";
  if (!isRepoName(name))
    return "Use only letters, digits, hyphens, underscores and dots in a repository name.";
  return null;
}

/** Why `owner` can't be an account or organisation login, else null. */
export function ownerProblem(owner: string): string | null {
  if (owner === "")
    return "Enter the account or organisation that will own it.";
  if (!isOwner(owner))
    return "An account or organisation name has at most 39 letters, digits or hyphens, and starts with a letter or digit.";
  return null;
}

/** True when the repository goes to the signed-in user (case-insensitive). */
export const ownsAsUser = (owner: string, login: string): boolean =>
  owner.toLowerCase() === login.toLowerCase();

interface WaitOptions {
  readonly attempts?: number;
  readonly delayMs?: number;
  sleep?(ms: number): Promise<void>;
  readonly signal?: AbortSignal;
}

const RETRYABLE = new Set(["empty", "not-found"]);
const MAX_DELAY_MS = 2000;

/** Runs `step` again while it answers null or an `empty`/`not-found` error; other errors are thrown at once. */
async function retrying<T>(
  step: () => Promise<T | null>,
  o: WaitOptions,
): Promise<T> {
  const attempts = o.attempts ?? 5;
  const sleep =
    o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let delay = o.delayMs ?? 500;
  let last: GithubError = new GithubError("empty", "Empty repository.");
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const value = await step();
      if (value !== null) return value;
    } catch (error) {
      if (!(error instanceof GithubError) || !RETRYABLE.has(error.kind))
        throw error;
      last = error;
    }
    if (attempt < attempts) {
      await sleep(delay);
      delay = Math.min(delay * 2, MAX_DELAY_MS);
    }
  }
  throw last;
}

/** Branch head right after creation: GitHub may take a moment to show the starting commit. */
export async function waitForBranchHead(
  client: GithubClient,
  repo: RepoRef,
  branch: string,
  o: WaitOptions = {},
): Promise<string> {
  return retrying(() => client.branchHead(repo, branch, o.signal), o);
}

/** The head and its tree listing (the tree read is retried the same way). */
export async function readCreatedRepository(
  client: GithubClient,
  created: CreatedRepository,
  o: { sleep?(ms: number): Promise<void>; signal?: AbortSignal } = {},
): Promise<{ readonly sha: string; readonly entries: readonly TreeEntry[] }> {
  const repo = { owner: created.owner, name: created.name };
  const sha = await waitForBranchHead(client, repo, created.defaultBranch, o);
  const entries = await retrying(async () => {
    const tree = await client.commitTree(repo, sha, o.signal);
    return client.listTree(repo, tree, o.signal);
  }, o);
  return { sha, entries };
}
