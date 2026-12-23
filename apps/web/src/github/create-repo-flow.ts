// Creating a repository for a new project (F-413, ADR 0125): phase A creates it on GitHub, phase B reads its starting commit and tree
// so the worker can store the project linked to it in one transaction. No React.
import { baselineFromTree } from "@nf-builder/sources";
import {
  type CreatedRepository,
  type GithubClient,
  ownerProblem,
  ownsAsUser,
  type RepositoryRequest,
  readCreatedRepository,
  repoNameProblem,
} from "@nf-builder/sources/github";
import type { NewProjectLink } from "../workspace/types";
import type { RepoForm } from "./repo-fields";

export type RepositoryChoice = Omit<RepositoryRequest, "org">;

/** The form's choice, or the message and the field it belongs on. */
export function repoChoice(
  form: RepoForm,
):
  | RepositoryChoice
  | { readonly error: string; readonly field: "owner" | "name" } {
  const owner = ownerProblem(form.owner);
  if (owner !== null) return { error: owner, field: "owner" };
  const name = repoNameProblem(form.name);
  if (name !== null) return { error: name, field: "name" };
  return { owner: form.owner, name: form.name, private: form.private };
}

export interface CreateRepoDeps {
  client(): GithubClient;
  /** The signed-in login, or null in a Studio: then GET /user tells the user endpoint from the organisation one. */
  login(): string | null;
}

/** The account the token belongs to: the signed-in login, else GET /user. */
async function accountLogin(
  deps: CreateRepoDeps,
  signal?: AbortSignal,
): Promise<string> {
  return deps.login() ?? (await deps.client().user(signal)).login;
}

/** The owner to start with in a Studio, where the login isn't known until GET /user answers; null when it can't be read. */
export async function resolveOwner(
  deps: CreateRepoDeps,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    return await accountLogin(deps, signal);
  } catch {
    return null;
  }
}

/** Phase A: creates the repository on GitHub. Throws GithubError. */
export async function createRemoteRepository(
  deps: CreateRepoDeps,
  choice: RepositoryChoice,
  signal?: AbortSignal,
): Promise<CreatedRepository> {
  const login = await accountLogin(deps, signal);
  return deps.client().createRepository(
    {
      owner: choice.owner,
      org: !ownsAsUser(choice.owner, login),
      name: choice.name,
      private: choice.private,
    },
    signal,
  );
}

/** Phase B: the starting commit and tree as a link for the worker. Throws a plain Error that says the repository exists. */
export async function linkFor(
  client: GithubClient,
  created: CreatedRepository,
  o: {
    sleep?(ms: number): Promise<void>;
    signal?: AbortSignal;
    /** What the user can do when the repository can't be read yet. */
    retry?: string;
  } = {},
): Promise<NewProjectLink> {
  try {
    const { sha, entries } = await readCreatedRepository(client, created, o);
    return {
      source: { kind: "github", repo: created.fullName, ref: null, sha },
      baseline: baselineFromTree(
        entries,
        entries.map((e) => e.path),
      ),
    };
  } catch (error) {
    if (o.signal?.aborted === true) throw error;
    throw new Error(
      `Created ${created.fullName} on GitHub, but couldn't read it yet. ${o.retry ?? "Press Create project to try again."}`,
      { cause: error },
    );
  }
}
