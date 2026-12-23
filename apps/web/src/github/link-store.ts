// Creating a repository for an open project (F-725, ADR 0137): save, create, read, link. One session per project, in memory
// only, so an attempt outlives the page and a created repository is never posted twice. No session holds a token (QA-33).
import {
  type CreatedRepository,
  type GithubClient,
  GithubError,
} from "@nf-builder/sources/github";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { getEngine } from "../engine/engine-client";
import {
  projectStore,
  storedProject,
  useProjects,
} from "../project/project-store";
import { currentPage } from "../shell/page-store";
import { type ToastInput, toast } from "../ui/toast-store";
import {
  LINK_REFUSALS,
  type ProjectMeta,
  type WorkspaceApi,
} from "../workspace/types";
import { type GithubMode, githubAccount } from "./account-store";
import {
  createRemoteRepository,
  linkFor,
  repoChoice,
} from "./create-repo-flow";
import {
  type CreateRepoProblem,
  creationProblem,
  TOKEN_REFUSED,
} from "./create-repo-messages";
import type { RepoForm } from "./repo-fields";
import { githubSync } from "./sync-store";

export type LinkPhase =
  | { readonly kind: "idle" }
  | {
      readonly kind: "creating" | "reading" | "linking";
      readonly slug: string;
    };

export interface LinkSession {
  readonly phase: LinkPhase;
  /** What the user typed; null follows the account and the project's name. */
  readonly typed: {
    readonly owner: string | null;
    readonly name: string | null;
    readonly private: boolean;
  };
  /** The repository GitHub has created and the project isn't linked to yet. */
  readonly created: CreatedRepository | null;
  readonly problem: CreateRepoProblem | null;
  /** The account's epoch when `problem` was set. */
  readonly epoch: number | null;
}

export const NEW_LINK: LinkSession = {
  phase: { kind: "idle" },
  typed: { owner: null, name: null, private: true },
  created: null,
  problem: null,
  epoch: null,
};

export interface LinkStoreDeps {
  workspace(): Pick<WorkspaceApi, "flush" | "checkLinkable" | "linkProject">;
  client(): GithubClient;
  account(): {
    readonly mode: GithubMode;
    readonly login: string | null;
    readonly epoch: number;
  };
  project(id: string): ProjectMeta | null;
  /** Whether the GitHub page is showing this project. */
  shown(id: string): boolean;
  markCreated(id: string): void;
  notify(input: ToastInput): void;
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface LinkActions {
  /** Records what the user changed, and clears the problem. */
  edit(projectId: string, change: Partial<RepoForm>): void;
  /** Creates the repository (unless one is kept), reads it and links the project. */
  submit(projectId: string, form: RepoForm): Promise<void>;
  /** "Use another repository": the created one stays on GitHub. */
  forget(projectId: string): void;
}

type LinkState = {
  readonly sessions: Readonly<Record<string, LinkSession>>;
} & LinkActions;

export type LinkStore = StoreApi<LinkState>;

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const sentence = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`;

export function createLinkStore(deps: LinkStoreDeps): LinkStore {
  return createStore<LinkState>((set, get) => {
    const session = (id: string): LinkSession => get().sessions[id] ?? NEW_LINK;
    const update = (id: string, change: Partial<LinkSession>): void =>
      set((s) => ({
        sessions: { ...s.sessions, [id]: { ...session(id), ...change } },
      }));
    const remove = (id: string): void =>
      set((s) => {
        const { [id]: _gone, ...sessions } = s.sessions;
        return { sessions };
      });
    const fail = (id: string, problem: CreateRepoProblem): void =>
      update(id, {
        phase: { kind: "idle" },
        problem,
        epoch: deps.account().epoch,
      });

    return {
      sessions: {},

      edit(id, change) {
        const { phase, typed } = session(id);
        if (phase.kind !== "idle") return;
        update(id, { typed: { ...typed, ...change }, problem: null });
      },

      forget(id) {
        if (session(id).phase.kind !== "idle") return;
        update(id, { created: null, problem: null });
      },

      async submit(id, form) {
        const before = session(id);
        const project = deps.project(id);
        if (
          before.phase.kind !== "idle" ||
          project === null ||
          project.source?.kind === "github"
        )
          return;
        let { created } = before;
        const { mode, login } = deps.account();
        const client = deps.client();
        // the latest name: the project may be renamed or deleted before the end
        const nameNow = () => deps.project(id)?.name ?? project.name;
        /** `refused`: another tab linked or deleted the project, and `problem` says so. */
        const ended = (problem: CreateRepoProblem, refused = false): void => {
          if (deps.project(id) === null) {
            remove(id);
            if (created !== null)
              deps.notify({
                key: `link:${id}`,
                tone: "error",
                text: `Created ${created.fullName} on GitHub, but the project was deleted before it could be linked.`,
              });
            return;
          }
          fail(id, problem);
          if (!deps.shown(id))
            deps.notify({
              key: `link:${id}`,
              tone: "error",
              text: refused
                ? problem.message
                : created === null
                  ? `Couldn't create a repository for ${nameNow()}. Open its GitHub page to see why.`
                  : `Created ${created.fullName} on GitHub, but ${nameNow()} isn't linked to it yet. Open its GitHub page to try again.`,
            });
        };

        if (created === null) {
          const choice = repoChoice(form);
          if ("error" in choice) {
            fail(id, {
              message: choice.error,
              field: choice.field,
              signIn: false,
            });
            return;
          }
          // set before the first await, so a repository is never asked for twice
          update(id, {
            phase: { kind: "creating", slug: `${choice.owner}/${choice.name}` },
            problem: null,
          });
          try {
            const save = await deps.workspace().flush();
            if (save.status === "failed")
              throw new Error(save.error ?? "unknown error");
          } catch (error) {
            ended({
              message: `The project couldn't be saved: ${sentence(reasonOf(error))} Nothing was created.`,
              field: null,
              signIn: false,
            });
            return;
          }
          try {
            await deps.workspace().checkLinkable(id);
          } catch (error) {
            const reason = reasonOf(error);
            const linked = reason === LINK_REFUSALS.linked;
            const deleted = reason === LINK_REFUSALS.deleted;
            ended(
              {
                message: linked
                  ? `${nameNow()} was linked to GitHub in another tab. Nothing was created. Reload this page to see it.`
                  : deleted
                    ? `${nameNow()} was deleted in another tab. Nothing was created.`
                    : `${sentence(reason)} Nothing was created.`,
                field: null,
                signIn: false,
              },
              linked || deleted,
            );
            return;
          }
          try {
            created = await createRemoteRepository(
              { client: () => client, login: () => login },
              choice,
            );
          } catch (error) {
            ended(creationProblem(error, choice, { mode, login }));
            return;
          }
        }
        const slug = created.fullName;
        update(id, {
          created,
          phase: { kind: "reading", slug },
          problem: null,
        });
        // another tab linked or deleted the project: this repository can't be linked from here
        let refused = false;
        try {
          const link = await linkFor(client, created, {
            retry: "Choose Link this project to try again.",
            ...(deps.sleep === undefined ? {} : { sleep: deps.sleep }),
          });
          update(id, { phase: { kind: "linking", slug } });
          try {
            // before the link, so the page never shows the other first push
            deps.markCreated(id);
            await deps.workspace().linkProject(id, link);
          } catch (error) {
            const reason = reasonOf(error);
            const linked = reason === LINK_REFUSALS.linked;
            const deleted = reason === LINK_REFUSALS.deleted;
            refused = linked || deleted;
            throw new Error(
              deleted
                ? `Created ${slug} on GitHub, but ${nameNow()} was deleted before it could be linked.`
                : linked
                  ? `Created ${slug} on GitHub, but couldn't link ${nameNow()} to it: it was linked to GitHub in another tab. Reload this page to see it.`
                  : `Created ${slug} on GitHub, but couldn't link this project to it: ${sentence(reason)}`,
            );
          }
        } catch (error) {
          const cause = error instanceof Error ? error.cause : undefined;
          // trying again can't help with a refused token
          const badToken =
            cause instanceof GithubError && cause.kind === "unauthorized";
          if (refused) update(id, { created: null });
          ended(
            {
              message: badToken
                ? `Created ${slug} on GitHub, but ${TOKEN_REFUSED}`
                : reasonOf(error),
              field: null,
              signIn: badToken && mode !== "studio",
            },
            refused,
          );
          return;
        }
        const name = nameNow();
        remove(id);
        deps.notify({
          key: `link:${id}`,
          tone: "success",
          text: `Created ${slug} and linked ${name} to it.`,
        });
      },
    };
  });
}

let store: LinkStore | undefined;

export function linkStore(): LinkStore {
  store ??= createLinkStore({
    workspace: getEngine,
    client: () => githubAccount().getState().client(),
    account: () => githubAccount().getState(),
    project: storedProject,
    shown: (id) =>
      currentPage() === "github" &&
      projectStore().getState().status.current?.id === id,
    markCreated: (id) => githubSync().getState().markCreated(id),
    notify: (input) => void toast(input),
  });
  return store;
}

export function useLinkSession(projectId: string | null): LinkSession {
  return useStore(linkStore(), (s) =>
    projectId === null ? NEW_LINK : (s.sessions[projectId] ?? NEW_LINK),
  );
}

/** True while an attempt runs, or a created repository isn't linked yet, for a project that is still there. */
export function useLinkPending(): boolean {
  const projects = useProjects((s) => s.status.projects);
  return useStore(linkStore(), (s) =>
    projects.some((p) => {
      const session = s.sessions[p.id];
      return (
        session !== undefined &&
        (session.phase.kind !== "idle" ||
          (session.created !== null && p.source?.kind !== "github"))
      );
    }),
  );
}
