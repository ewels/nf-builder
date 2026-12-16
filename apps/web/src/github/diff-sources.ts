// Where the diffs of changed files read their two sides (F-411, UX-63): the baseline from GitHub through a session cache, the current
// text from the engine. Shared by the Changes tab and, until the hand-off, the push dialog.
import { parseRepoInput } from "@nf-builder/sources/github";
import { getEngine } from "../engine/engine-client";
import { githubAccount } from "./account-store";
import { type BaselineTexts, createBaselineTexts } from "./baseline-text";
import type { DiffSources } from "./push-diff";

/** One per session, so a file already loaded is never requested twice. */
export const baselineTexts: BaselineTexts = createBaselineTexts(() =>
  githubAccount().getState().client(),
);

export function diffSourcesFor(
  repo: string,
  /** The baseline blob SHAs by path; a function reads the latest at each call, so a recount doesn't need new sources. */
  baselineShas:
    | Readonly<Record<string, string>>
    | (() => Readonly<Record<string, string>>),
): DiffSources {
  const parsed = parseRepoInput(repo, "");
  return {
    async baseline(path, signal) {
      if ("error" in parsed)
        throw new Error("The repository name isn't valid.");
      const sha =
        (typeof baselineShas === "function" ? baselineShas() : baselineShas)[
          path
        ] ?? null;
      if (sha === null) return null;
      const got = await baselineTexts.text(parsed.repo, sha, signal);
      return "text" in got ? got.text : "binary";
    },
    async current(path) {
      const text = await getEngine().readFile(path);
      if (text !== null) return text;
      return (await getEngine().readBytes(path)) === null ? null : "binary";
    },
  };
}
