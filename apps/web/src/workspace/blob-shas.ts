// Blob SHA caches for the change list (F-408, ADR 0117 point 6). Nothing here is persisted.
import { gitBlobSha, storedBytes } from "@nf-builder/sources";
import type { StoredFile } from "./types";

export interface BlobShaCache {
  /** The open project: per-path SHAs, filled lazily, dropped by `forget`. */
  readonly open: {
    reset(projectId: string | null): void;
    forget(paths: Iterable<string>): void;
    sha(
      path: string,
      read: () => Promise<Uint8Array | null>,
    ): Promise<string | null>;
  };
  /** Other projects: the whole map, reused while `updatedAt` is unchanged. */
  stored(
    projectId: string,
    updatedAt: number,
    files: () => Promise<readonly StoredFile[]>,
  ): Promise<ReadonlyMap<string, string>>;
  drop(projectId: string): void;
}

export function createBlobShaCache(
  hash: (bytes: Uint8Array) => Promise<string> = gitBlobSha,
): BlobShaCache {
  let openShas = new Map<string, string>();
  const stored = new Map<
    string,
    { readonly updatedAt: number; readonly shas: ReadonlyMap<string, string> }
  >();
  return {
    open: {
      reset: () => {
        openShas = new Map();
      },
      forget: (paths) => {
        for (const path of paths) openShas.delete(path);
      },
      sha: async (path, read) => {
        const have = openShas.get(path);
        if (have !== undefined) return have;
        const bytes = await read();
        if (bytes === null) return null;
        const sha = await hash(bytes);
        openShas.set(path, sha);
        return sha;
      },
    },
    stored: async (projectId, updatedAt, files) => {
      const have = stored.get(projectId);
      if (have?.updatedAt === updatedAt) return have.shas;
      const shas = new Map<string, string>();
      for (const f of await files())
        shas.set(f.path, await hash(storedBytes(f)));
      stored.set(projectId, { updatedAt, shas });
      return shas;
    },
    drop: (projectId) => {
      stored.delete(projectId);
    },
  };
}
