// What the user reads when a GitHub import fails (F-401, IO-14). British English, sentence case.
import { GithubError } from "@nf-builder/sources/github";

/** What the user can do about a failed import, beside reading the message (F-319, UX-61). */
export type ImportErrorAction =
  | "retry"
  | "change-repo"
  | "sign-in"
  | "open-on-github"
  | "change-ref"
  | "add-ignore"
  | "report";

export interface ImportErrorView {
  /** The note's heading: what failed, in a few words (F-714, UX-61). */
  readonly title: string;
  readonly message: string;
  readonly actions: readonly ImportErrorAction[];
}

/** The project's issues page. Nothing about the project or the import is put in it (IO-40). */
const PROJECT_REPO = "ewels/nf-builder";
export const REPORT_URL = `https://github.com/${PROJECT_REPO}/issues`;

/** The repository's page on GitHub, or null when `repo` isn't a plain owner/name (it may be the text the user typed). */
export function repoUrl(repo: string): string | null {
  return /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}` : null;
}

export function importErrorMessage(
  error: unknown,
  ctx: { repo: string; ref: string | null },
): string {
  return importErrorView(error, ctx).message;
}

/** The message and the actions that fit the failure: retry what may pass, fix what the user typed, or report the unknown. */
export function importErrorView(
  error: unknown,
  ctx: { repo: string; ref: string | null },
): ImportErrorView {
  const message = messageOf(error, ctx);
  if (!(error instanceof GithubError))
    return { title: "Import failed", message, actions: ["report"] };
  switch (error.kind) {
    case "network":
      return { title: "Couldn't reach GitHub", message, actions: ["retry"] };
    case "rate-limited":
    case "refused":
      return {
        title: "GitHub is limiting requests",
        message,
        actions: ["retry"],
      };
    case "download":
    case "incomplete":
      return { title: "Download failed", message, actions: ["retry"] };
    case "not-found":
      return {
        title: "Repository not found",
        message,
        actions: error.authenticated
          ? ["change-repo", "open-on-github"]
          : ["change-repo", "sign-in", "open-on-github"],
      };
    case "unauthorized":
      return {
        title: "GitHub didn't accept the token",
        message,
        actions: ["sign-in"],
      };
    case "no-such-ref":
      return {
        title: "Branch, tag or commit not found",
        message,
        actions: ["open-on-github", "change-ref"],
      };
    case "invalid-input":
      return { title: "Check the repository", message, actions: [] };
    case "empty":
      return { title: "Empty repository", message, actions: [] };
    case "truncated":
      return { title: "Repository too large", message, actions: [] };
    case "aborted":
      return { title: "Import cancelled", message, actions: [] };
    default:
      return { title: "Import failed", message, actions: ["report"] };
  }
}

function messageOf(
  error: unknown,
  ctx: { repo: string; ref: string | null },
): string {
  if (!(error instanceof GithubError))
    return error instanceof Error ? error.message : String(error);
  switch (error.kind) {
    case "invalid-input":
      return error.message === "not-github"
        ? "Only github.com repositories can be imported."
        : "Enter a repository as owner/name or a github.com address.";
    case "not-found":
      return error.authenticated
        ? `${ctx.repo} wasn't found, or your token can't read it. Check the name and the token's repository access.`
        : `${ctx.repo} wasn't found on GitHub. Check the name, or sign in if it's private.`;
    case "unauthorized":
      return "Your GitHub token is invalid, expired or revoked. Nothing was imported. Sign in again with a new token.";
    case "no-such-ref":
      return `${ctx.repo} has no branch, tag or commit called ${ctx.ref ?? "HEAD"}.`;
    case "empty":
      return `${ctx.repo} is an empty repository.`;
    case "rate-limited":
      if (error.host === "raw")
        return "GitHub is limiting downloads right now. Nothing was imported. Try again in a few minutes.";
      return `${
        error.authenticated
          ? "GitHub's request limit for your token is used up."
          : "GitHub's limit of 60 requests an hour without signing in is used up for this network."
      } ${
        error.resetAt === null
          ? "Try again in a few minutes."
          : `Try again after ${new Date(error.resetAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`
      }`;
    case "refused":
      return `GitHub refused the request for now. Try again in ${
        error.retryAfterSeconds === null
          ? "a minute"
          : `${error.retryAfterSeconds} seconds`
      }.`;
    case "truncated":
      return `${ctx.repo} has too many files for GitHub to list in one request, so it can't be imported.`;
    case "network":
      return "Couldn't reach GitHub. Check your connection and try again.";
    case "download":
      return `Couldn't download ${error.path ?? "a file"} from GitHub (HTTP ${error.status ?? "error"}). Nothing was imported.`;
    case "incomplete":
      return `${error.path ?? "A file"} didn't download completely. Nothing was imported.`;
    case "aborted":
      return "Import cancelled. Nothing was imported.";
    default:
      return "GitHub sent an answer this page didn't expect. Nothing was imported.";
  }
}
