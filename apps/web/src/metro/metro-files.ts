// Which `.mmd` files are metro maps, and what is left out of one nf-builder didn't make before it is drawn (F-724,
// UX-16, FI-54). Every test here reads a line once: the files are other people's.
import { METRO_MMD_PATH } from "@nf-builder/engine";

/** Folders whose maps aren't the pipeline's own. */
const NOT_OURS = [".nf-builder/", "modules/", "pipelines/"];
const CONFIG = "nextflow.config";

/**
 * The `.mmd` files that can be the pipeline's metro map by name: the main one first, then the others by path. Left out:
 * the builder's folder, modules, included pipelines and any folder below the root with its own nextflow.config.
 */
export function candidateMmds(
  files: readonly { readonly path: string }[],
): readonly string[] {
  const nested = files.flatMap(({ path }) =>
    path.endsWith(`/${CONFIG}`) ? [path.slice(0, -CONFIG.length)] : [],
  );
  const skipped = [...NOT_OURS, ...nested];
  const others = files
    .map((f) => f.path)
    .filter(
      (path) =>
        path.endsWith(".mmd") &&
        path !== METRO_MMD_PATH &&
        !skipped.some((folder) => path.startsWith(folder)),
    )
    .sort();
  return files.some((f) => f.path === METRO_MMD_PATH)
    ? [METRO_MMD_PATH, ...others]
    : others;
}

/** True when a line of the text is an nf-metro directive; plain Mermaid has none. */
export const hasMetroLine = (text: string): boolean =>
  /^[ \t]*%%metro\b/m.test(text);

/** The text without its `%%metro logo:` lines: the picture they name isn't given to the renderer. */
export function withoutLogo(text: string): {
  readonly text: string;
  readonly removed: boolean;
} {
  const out = text.replace(/^[ \t]*%%metro[ \t]*logo:.*(?:\r\n|\n|\r)?/gm, "");
  return { text: out, removed: out !== text };
}
