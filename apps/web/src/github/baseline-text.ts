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

/** The shared read, abandoned (not cancelled) when this consumer's signal aborts. */
function raced<T>(shared: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal === undefined) return shared;
  return new Promise<T>((resolve, reject) => {
    const abandon = () => reject(signal.reason);
    if (signal.aborted) return abandon();
    signal.addEventListener("abort", abandon, { once: true });
    shared.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", abandon);
    });
  });
}

export function createBaselineTexts(client: () => GithubClient): BaselineTexts {
  const texts = new Map<string, Promise<BaselineText>>();
  return {
    text(repo, sha, signal) {
      const key = `${repo.owner}/${repo.name}@${sha}`;
      const hit = texts.get(key);
      if (hit !== undefined) return raced(hit, signal);
      const pending = (async (): Promise<BaselineText> => {
        // the shared read never takes a consumer's signal: it finishes for the next consumer
        const bytes = new Uint8Array(await client().readBlob(repo, sha));
        const text = decodeText(bytes);
        return text === null ? { binary: true } : { text };
      })();
      texts.set(key, pending);
      pending.catch(() => {
        if (texts.get(key) === pending) texts.delete(key);
      });
      return raced(pending, signal);
    },
  };
}
