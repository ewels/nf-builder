// What the user reads when creating a repository fails (F-413, ADR 0125 point 5). British English, sentence case. Every text is fixed
// or built from the owner and name the user typed; GitHub's own words appear only for a `rejected` call, already sanitised (QA-33).
import { GithubError, ownsAsUser } from "@nf-builder/sources/github";
import type { GithubMode } from "./account-store";
import type { RepositoryChoice } from "./create-repo-flow";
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

/** The part of a problem a field shows (F-413). */
export type RepoFieldProblem = Pick<CreateRepoProblem, "message" | "field">;

export function createRepoProblem(
  error: unknown,
  ctx: CreateRepoContext,
): CreateRepoProblem {
  const problem = (
    text: string,
    field: CreateRepoProblem["field"] = null,
    signIn = false,
  ): CreateRepoProblem => ({ message: `${text} ${NOTHING}`, field, signIn });
  if (!(error instanceof GithubError))
    return problem("Couldn't create the repository.");
  switch (error.kind) {
    case "repo-exists":
      return problem(
        `${ctx.owner}/${ctx.name} already exists on GitHub. Choose another repository name.`,
        "name",
      );
    case "repo-create-refused":
      return problem(
        ctx.studio
          ? "This Studio's token can't create repositories. Give the Studio's GITHUB_TOKEN secret the Repository creation: Read and write permission, then restart the Studio."
          : ctx.org
            ? `Couldn't create a repository in ${ctx.owner}. Check that ${ctx.owner} is an organisation you can create repositories in, and that the token's resource owner is ${ctx.owner} with Repository creation: Read and write.`
            : "This token can't create repositories. Edit the token on GitHub and give it Repository creation: Read and write, then try again.",
        "owner",
      );
    case "unauthorized":
      return problem(
        "GitHub didn't accept the token. Sign in again with a new token.",
        null,
        !ctx.studio,
      );
    case "network":
      return problem(
        "Couldn't reach GitHub. Check your connection and try again.",
      );
    case "rate-limited":
    case "refused":
      return problem(`GitHub is limiting requests. Try again ${when(error)}.`);
    case "rejected": {
      const said = error.remoteMessage ?? "no reason given";
      return problem(
        `GitHub refused the repository: ${/[.!?]$/.test(said) ? said : `${said}.`}`,
        error.remoteField === "name" ? "name" : null,
      );
    }
    case "aborted":
      return problem("Cancelled.");
    default:
      return problem(
        `GitHub answered with an error${error.status === null ? "" : ` (HTTP ${error.status})`}.`,
      );
  }
}

/** createRepoProblem with the context worked out from the choice and the account. */
export function creationProblem(
  error: unknown,
  choice: RepositoryChoice,
  account: { readonly mode: GithubMode; readonly login: string | null },
): CreateRepoProblem {
  return createRepoProblem(error, {
    owner: choice.owner,
    name: choice.name,
    org: account.login !== null && !ownsAsUser(choice.owner, account.login),
    studio: account.mode === "studio",
  });
}
