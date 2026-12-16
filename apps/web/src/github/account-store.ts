// The GitHub account (F-402, IO-15, UX-63, ADR 0116): none, a token the user pasted, or a Studio's own token (ADR 0114). The
// token lives in a closure inside the store factory and never in state, so snapshots and devtools can't hold it (QA-33).
// Main thread only: the worker stores the remembered `{token, login}` but never sees the client.
import {
  createGithubClient,
  type FetchLike,
  type GithubBases,
  type GithubClient,
  tokenProblem,
} from "@nf-builder/sources/github";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { getEngine } from "../engine/engine-client";
import type { WorkspaceApi } from "../workspace/types";
import { signInErrorMessage } from "./account-messages";
import { studioGithub } from "./studio-runtime";

export type GithubMode = "none" | "token" | "studio";

/** What a Studio's runtime file says about its GitHub proxy (F-412). */
export interface StudioGithub {
  readonly bases: GithubBases;
  readonly tokenAvailable: boolean;
}

export interface GithubAccountState {
  readonly started: boolean;
  readonly mode: GithubMode;
  readonly login: string | null;
  readonly remembered: boolean;
  /** A Studio without a GITHUB_TOKEN secret: behaves as Pages, and the dialog says how to add one (ADR 0115 point 5). */
  readonly studioHint: boolean;
  readonly dialogOpen: boolean;
  readonly opener: HTMLElement | null;
  /** Set when sign-in worked but the token couldn't be stored. */
  readonly rememberFailed: string | null;
  /** Counts sign-ins and sign-outs, so a change of token is a change of identity. */
  readonly epoch: number;
}

export interface GithubAccountActions {
  /** Reads the runtime file, else the remembered account; no request to GitHub. */
  start(): Promise<void>;
  /** Checks the token with GET /user, then holds it (and stores it when `remember`). Rejects with a message that never holds the token. */
  signIn(token: string, remember: boolean, signal?: AbortSignal): Promise<void>;
  signOut(): Promise<void>;
  openDialog(opener?: HTMLElement | null): void;
  closeDialog(): void;
  /** The client for the current mode. */
  client(): GithubClient;
  /** Changes whenever the identity changes, so the import hook knows to drop a listing. */
  identity(): string;
}

export interface GithubAccountDeps {
  readonly workspace: () => WorkspaceApi;
  readonly fetch: FetchLike;
  /** The Studio's runtime file, or null outside a Studio (F-412). */
  readonly runtime?: () => Promise<StudioGithub | null>;
}

export type GithubAccountStore = StoreApi<
  GithubAccountState & GithubAccountActions
>;

export function createGithubAccountStore(
  deps: GithubAccountDeps,
): GithubAccountStore {
  let token: string | null = null;
  let studio: StudioGithub | null = null;
  return createStore<GithubAccountState & GithubAccountActions>((set, get) => ({
    started: false,
    mode: "none",
    login: null,
    remembered: false,
    studioHint: false,
    dialogOpen: false,
    opener: null,
    rememberFailed: null,
    epoch: 0,

    async start() {
      let found: StudioGithub | null = null;
      try {
        found = (await deps.runtime?.()) ?? null;
      } catch {
        found = null;
      }
      // Studio mode needs the Studio's token; without one the app behaves as on Pages (ADR 0115 point 5)
      studio = found?.tokenAvailable === true ? found : null;
      if (studio !== null) {
        set({ started: true, mode: "studio" });
        return;
      }
      let saved = null;
      try {
        saved = await deps.workspace().readSetting("github.account");
      } catch {
        saved = null;
      }
      if (saved !== null) token = saved.token;
      set({
        started: true,
        mode: saved === null ? "none" : "token",
        login: saved?.login ?? null,
        remembered: saved !== null,
        studioHint: found !== null,
        epoch: get().epoch + 1,
      });
    },

    async signIn(text, remember, signal) {
      if (studio !== null)
        throw new Error("This Studio supplies its own GitHub token.");
      const problem = tokenProblem(text);
      if (problem !== null) throw new Error(problem);
      const candidate = text.trim();
      let login: string;
      try {
        login = (
          await createGithubClient({
            fetch: deps.fetch,
            token: candidate,
          }).user(signal)
        ).login;
      } catch (error) {
        throw new Error(signInErrorMessage(error));
      }
      const wasRemembered = get().remembered;
      token = candidate;
      let remembered = false;
      let rememberFailed: string | null = null;
      if (remember) {
        try {
          await deps
            .workspace()
            .writeSetting("github.account", { token: candidate, login });
          remembered = true;
        } catch (error) {
          rememberFailed =
            error instanceof Error
              ? error.message
              : "Couldn't store the token.";
        }
      } else if (wasRemembered) {
        await deps
          .workspace()
          .deleteSetting("github.account")
          .catch(() => undefined);
      }
      set({
        mode: "token",
        login,
        remembered,
        rememberFailed,
        epoch: get().epoch + 1,
      });
    },

    async signOut() {
      // Forget the token now, but report signed out only once the remembered copy is gone: a reload in between
      // would otherwise read it back and sign in again (IO-15).
      token = null;
      await deps
        .workspace()
        .deleteSetting("github.account")
        .catch(() => undefined);
      set({
        mode: studio === null ? "none" : "studio",
        login: null,
        remembered: false,
        rememberFailed: null,
        epoch: get().epoch + 1,
      });
    },

    openDialog(opener) {
      set({ dialogOpen: true, opener: opener ?? null });
    },

    closeDialog() {
      set({ dialogOpen: false });
    },

    client() {
      if (studio !== null)
        return createGithubClient({
          fetch: deps.fetch,
          bases: studio.bases,
          proxied: true,
          contents: "blobs",
          credentials: "same-origin",
        });
      return createGithubClient(
        token === null ? { fetch: deps.fetch } : { fetch: deps.fetch, token },
      );
    },

    identity() {
      const { mode, login, epoch } = get();
      return `${mode}:${login ?? ""}:${epoch}`;
    },
  }));
}

let store: GithubAccountStore | undefined;

/** The page's account store; `fetch` is looked up on each call so a test can replace it. */
export function githubAccount(): GithubAccountStore {
  store ??= createGithubAccountStore({
    workspace: getEngine,
    runtime: studioGithub,
    fetch: (url, init) => globalThis.fetch(url, init),
  });
  return store;
}

export function useGithubAccount<T>(
  selector: (state: GithubAccountState & GithubAccountActions) => T,
): T {
  return useStore(githubAccount(), selector);
}

/** Starts the account once from `main.tsx`. */
export function startGithubAccount(): void {
  void githubAccount().getState().start();
}
