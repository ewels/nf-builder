// The baseline text of a file for the push dialog's diffs (F-411, UX-63): one blob read per (repository, blob SHA), kept for the
// session. A failed read is evicted, so Retry asks again.

import type { GithubClient, RepoRef } from "@nf-builder/sources/github";
import { decodeText } from "@nf-builder/sources/import";

export type BaselineText =
  | { readonly text: string }
  | { readonly binary: true };

export interface BaselineTexts {
  /** The text of a blob by SHA; `{ binary: true }` when it isn't UTF-8 text. A BOM survives. */
  text(repo: RepoRef, sha: string, signal?: AbortSignal): Promise<BaselineText>;
}

export function createBaselineTexts(client: () => GithubClient): BaselineTexts {
  const texts = new Map<string, Promise<BaselineText>>();
  return {
    text(repo, sha, signal) {
      const key = `${repo.owner}/${repo.name}@${sha}`;
      const hit = texts.get(key);
      if (hit !== undefined) return hit;
      const pending = (async (): Promise<BaselineText> => {
        const bytes = new Uint8Array(
          await client().readBlob(repo, sha, signal),
        );
        const text = decodeText(bytes);
        return text === null ? { binary: true } : { text };
      })();
      texts.set(key, pending);
      pending.catch(() => {
        if (texts.get(key) === pending) texts.delete(key);
      });
      return pending;
    },
  };
}
