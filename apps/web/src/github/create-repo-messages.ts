// What the user reads when creating a repository fails (F-413, ADR 0125 point 5). British English, sentence case. Every text is fixed
// or built from the owner and name the user typed; GitHub's own words appear only for a `rejected` call, already sanitised (QA-33).
import { GithubError } from "@nf-builder/sources/github";
import { when } from "./push-messages";

export interface CreateRepoProblem {
  readonly message: string;
  /** Which field shows it; null shows it as the dialog's alert. */
  readonly field: "owner" | "name" | null;
  readonly signIn: boolean;
}

export interface CreateRepoContext {
  readonly owner: string;
  readonly name: string;
  readonly org: boolean;
  readonly studio: boolean;
}

const NOTHING = "Nothing was created.";

export function createRepoProblem(
  error: unknown,
  ctx: CreateRepoContext,
): CreateRepoProblem {
  const alert = (text: string, signIn = false): CreateRepoProblem => ({
    message: `${text} ${NOTHING}`,
    field: null,
    signIn,
  });
  if (!(error instanceof GithubError))
    return alert("Couldn't create the repository.");
  switch (error.kind) {
    case "repo-exists":
      return {
        message: `${ctx.owner}/${ctx.name} already exists on GitHub. Choose another repository name. ${NOTHING}`,
        field: "name",
        signIn: false,
      };
    case "repo-create-refused": {
      const text = ctx.studio
        ? "This Studio's token can't create repositories. Give the token in the Studio's GITHUB_TOKEN secret Repository creation: Read and write, then start the Studio again."
        : ctx.org
          ? `Couldn't create a repository in ${ctx.owner}. Check that ${ctx.owner} is an organisation you can create repositories in, and that the token's resource owner is ${ctx.owner} with Repository creation: Read and write.`
          : "This token can't create repositories. Edit the token on GitHub and give it Repository creation: Read and write, then try again.";
      return { message: `${text} ${NOTHING}`, field: "owner", signIn: false };
    }
    case "unauthorized":
      return alert(
        "GitHub didn't accept the token. Sign in again with a new token.",
        !ctx.studio,
      );
    case "network":
      return alert(
        "Couldn't reach GitHub. Check your connection and try again.",
      );
    case "rate-limited":
    case "refused":
      return alert(`GitHub is limiting requests. Try again ${when(error)}.`);
    case "rejected":
      return {
        message: `GitHub refused the repository: ${error.remoteMessage ?? "no reason given."} ${NOTHING}`,
        field: "name",
        signIn: false,
      };
    case "aborted":
      return alert("Cancelled.");
    default:
      return alert(
        `GitHub answered with an error${error.status === null ? "" : ` (HTTP ${error.status})`}.`,
      );
  }
}
