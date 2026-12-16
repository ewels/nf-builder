// The baseline text of a file for the push dialog's diffs (F-411, UX-63): one blob read per (repository, blob SHA), kept for the
// session, and one tree listing per (repository, commit) to find a path's blob SHA. A failed read is evicted, so Retry asks again.

import type { GithubClient, RepoRef } from "@nf-builder/sources/github";
import { decodeText } from "@nf-builder/sources/import";

export type BaselineText =
  | { readonly text: string }
  | { readonly binary: true };

export interface BaselineTexts {
  /** The text of a blob by SHA; `{ binary: true }` when it isn't UTF-8 text. A BOM survives. */
  text(repo: RepoRef, sha: string, signal?: AbortSignal): Promise<BaselineText>;
  /** The blob SHA of a path in the commit's tree, or null when the commit has no such file. */
  shaOf(
    repo: RepoRef,
    commit: string,
    path: string,
    signal?: AbortSignal,
  ): Promise<string | null>;
}

const slug = (r: RepoRef) => `${r.owner}/${r.name}`;

export function createBaselineTexts(client: () => GithubClient): BaselineTexts {
  const texts = new Map<string, Promise<BaselineText>>();
  const trees = new Map<string, Promise<ReadonlyMap<string, string>>>();

  const cached = <T>(
    cache: Map<string, Promise<T>>,
    key: string,
    load: () => Promise<T>,
  ): Promise<T> => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const pending = load();
    cache.set(key, pending);
    pending.catch(() => {
      if (cache.get(key) === pending) cache.delete(key);
    });
    return pending;
  };

  return {
    text: (repo, sha, signal) =>
      cached(texts, `${slug(repo)}@${sha}`, async () => {
        const bytes = new Uint8Array(
          await client().readBlob(repo, sha, signal),
        );
        const text = decodeText(bytes);
        return text === null ? { binary: true } : { text };
      }),
    async shaOf(repo, commit, path, signal) {
      const tree = await cached(trees, `${slug(repo)}@${commit}`, async () => {
        const entries = await client().listTree(repo, commit, signal);
        return new Map(
          entries.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]),
        );
      });
      return tree.get(path) ?? null;
    },
  };
}
