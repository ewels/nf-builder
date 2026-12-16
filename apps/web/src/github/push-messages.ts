// What the user reads when a push fails (F-409, ADR 0114 point 8). British English, sentence case. Every text is fixed or built from
// the repository name and numbers; GitHub's own words appear only for a `rejected` push, already sanitised by the client (QA-33).
import { GithubError } from "@nf-builder/sources/github";

export interface PushProblem {
  readonly title: string;
  readonly message: string;
  /** Offer Retry: it runs the whole push again. */
  readonly retry: boolean;
  /** Offer Sign in to GitHub…. */
  readonly signIn: boolean;
  /** Tells the dialog how to go on: back to ready with a new branch to choose (F-409). */
  readonly code?: "not-fast-forward" | "ref-exists";
}

export interface PushProblemContext {
  readonly repo: string;
  /** The change set touches `.github/workflows/`. */
  readonly touchesWorkflows: boolean;
  readonly studio: boolean;
  /** The branch the push targeted: the imported branch, or the new branch name. */
  readonly branch?: string;
}

const NOTHING = "Nothing was pushed.";
const pad = (n: number) => String(n).padStart(2, "0");

export function when(error: GithubError): string {
  if (error.resetAt !== null) {
    const d = new Date(error.resetAt);
    return `after ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const s = error.retryAfterSeconds;
  if (s === null) return "in a few minutes";
  if (s < 90) return `in ${Math.max(1, Math.round(s))} seconds`;
  return `in ${Math.round(s / 60)} minutes`;
}

/**
 * What a refused fast-forward means, from a second look at the branch (ADR 0118 point 5): GitHub answers 422 for a moved head and for a
 * protected branch alike. `moved` is true when the head moved, false when it didn't, null when the second look failed.
 */
export function refusedFastForward(
  branch: string | null,
  moved: boolean | null,
): PushProblem {
  const name = branch ?? "The branch";
  const base = {
    retry: false,
    signIn: false,
    code: "not-fast-forward",
  } as const;
  if (moved === true)
    return {
      ...base,
      title: "The branch changed while pushing",
      message: `${name} changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.`,
    };
  if (moved === false)
    return {
      ...base,
      title: "GitHub refused to update the branch",
      message: `GitHub didn't accept a direct commit to ${name}; it may be protected. Push to a new branch and open a pull request instead.`,
    };
  return {
    ...base,
    title: "Couldn't update the branch",
    message: `${name} wasn't updated. Push to a new branch instead.`,
  };
}

export function pushProblem(
  error: unknown,
  context: PushProblemContext,
): PushProblem {
  const generic = (status: number | null, message?: string): PushProblem => ({
    title: "The push didn't finish",
    message:
      message ??
      (status === null
        ? `GitHub answered with an error. ${NOTHING}`
        : `GitHub answered with an error (HTTP ${status}). ${NOTHING}`),
    retry: false,
    signIn: false,
  });
  if (!(error instanceof GithubError)) return generic(null);
  const workflow: PushProblem = {
    title: "Pushing workflow files needs the Workflows permission",
    message: `This push changes files in .github/workflows/. Give the token Workflows: Read and write, then try again. ${NOTHING}`,
    retry: false,
    signIn: false,
  };
  switch (error.kind) {
    case "unauthorized":
      return {
        title: "GitHub didn't accept the token",
        message: `Your GitHub token is invalid, expired or revoked. ${NOTHING} Sign in again with a new token.`,
        retry: false,
        signIn: !context.studio,
      };
    case "workflow-permission":
      return workflow;
    case "no-write-access":
    case "rejected":
      if (
        context.touchesWorkflows &&
        error.status !== null &&
        [403, 404, 422].includes(error.status)
      )
        return workflow;
      if (error.kind === "no-write-access")
        return {
          title: `The token can't write to ${context.repo}`,
          message: `Give the token access to ${context.repo} with Contents: Read and write, then try again. ${NOTHING}`,
          retry: false,
          signIn: false,
        };
      if (error.remoteMessage !== null)
        return {
          title: "GitHub refused the push",
          message: `GitHub said: ${error.remoteMessage} ${NOTHING}`,
          retry: false,
          signIn: false,
        };
      return error.status === null
        ? generic(null, error.message)
        : generic(error.status);
    case "network":
      return {
        title: "Couldn't reach GitHub",
        message: `Check your connection and try again. ${NOTHING}`,
        retry: true,
        signIn: false,
      };
    case "rate-limited":
    case "refused":
      return {
        title: "GitHub is limiting requests",
        message: `Try again ${when(error)}. ${NOTHING}`,
        retry: true,
        signIn: false,
      };
    case "aborted":
      return {
        title: "The push was cancelled",
        message: NOTHING,
        retry: true,
        signIn: false,
      };
    case "ref-exists":
      return {
        title: "That branch already exists",
        message: `A branch named ${context.branch ?? "that"} already exists on GitHub. Choose another name.`,
        retry: false,
        signIn: false,
        code: "ref-exists",
      };
    case "not-fast-forward":
      return {
        title: "The branch changed while pushing",
        message: `${context.branch ?? "The branch"} changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.`,
        retry: false,
        signIn: false,
        code: "not-fast-forward",
      };
    default:
      return error.status === null
        ? generic(null, error.kind === "unexpected" ? error.message : undefined)
        : generic(error.status);
  }
}
