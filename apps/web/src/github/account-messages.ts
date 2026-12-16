// What the user reads when signing in to GitHub fails (F-402, IO-15). British English, sentence case. No message holds the
// token or any text taken from the failure: they are fixed strings (QA-33).
import { GithubError } from "@nf-builder/sources/github";

export function signInErrorMessage(error: unknown): string {
  if (!(error instanceof GithubError))
    return "Couldn't check the token with GitHub. Try again.";
  switch (error.kind) {
    case "unauthorized":
      return "GitHub didn't accept that token. Check that it is correct and hasn't expired or been revoked.";
    case "network":
      return "Couldn't reach GitHub. Check your connection and try again.";
    case "rate-limited":
    case "refused":
      return "GitHub is limiting requests right now. Try again in a few minutes.";
    case "aborted":
      return "Cancelled.";
    default:
      return "GitHub sent an answer this page didn't expect. Try again.";
  }
}
