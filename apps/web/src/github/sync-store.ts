// What the page knows about the open project's GitHub state (F-409, F-410): whether the Commit and push dialog is open, and the last
// head check. Vanilla zustand plus a hook, like `account-store.ts`. F-410 adds the change counts and their triggers.
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";

export interface GithubSyncState {
  /** The last head check for a project (the dialog opened, or Refresh); memory only. */
  readonly remote: {
    readonly projectId: string;
    readonly sourceSha: string;
    readonly head: string | null;
  } | null;
  readonly push: {
    readonly open: boolean;
    readonly opener: HTMLElement | null;
  };
}

export interface GithubSyncActions {
  noteRemote(projectId: string, sourceSha: string, head: string | null): void;
  openPush(opener?: HTMLElement | null): void;
  closePush(): void;
}

export type GithubSyncStore = StoreApi<GithubSyncState & GithubSyncActions>;

export function createGithubSyncStore(): GithubSyncStore {
  return createStore<GithubSyncState & GithubSyncActions>((set) => ({
    remote: null,
    push: { open: false, opener: null },
    noteRemote(projectId, sourceSha, head) {
      set({ remote: { projectId, sourceSha, head } });
    },
    openPush(opener) {
      set({ push: { open: true, opener: opener ?? null } });
    },
    closePush() {
      set((s) => ({ push: { open: false, opener: s.push.opener } }));
    },
  }));
}

let store: GithubSyncStore | undefined;

export function githubSync(): GithubSyncStore {
  store ??= createGithubSyncStore();
  return store;
}

export function useGithubSync<T>(
  selector: (state: GithubSyncState & GithubSyncActions) => T,
): T {
  return useStore(githubSync(), selector);
}
