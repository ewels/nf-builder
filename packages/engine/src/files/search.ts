// The Files view's search (UX-16, ADR-0130): pure, built on the main thread from the worker's file list.
import { ANY_FOLDER, globMatches, globTokens } from "@nf-builder/lang-core";
import type { FileSummary } from "../service/types";
import { compareNames, fileRow, folderSet } from "./tree";
import type { FileTreeRow, RegistryFolder } from "./types";

/** One term of a query, compiled; `path` and `name` are lowercase. */
interface Term {
  readonly negated: boolean;
  matches(path: string, name: string): boolean;
  /** Whether the term is plain text spelling the file's whole name, which ranks the file first. */
  isName(name: string): boolean;
  /** Whether the file's name alone satisfies it, which ranks the file higher. */
  inName(name: string): boolean;
}

function compile(word: string): Term | null {
  const negated = word.startsWith("!");
  let body = negated ? word.slice(1) : word;
  if (body === "") return null;
  if (!/[*?[{]/.test(body)) {
    // a leading / or ./ anchors the text to the project root
    const rooted = /^\.?\//.exec(body)?.[0] ?? "";
    const text = body.slice(rooted.length);
    return {
      negated,
      matches:
        rooted === ""
          ? (path) => `/${path}`.includes(text)
          : (path) => path.startsWith(text),
      isName: (name) => name === text,
      inName: (name) => rooted === "" && name.includes(text),
    };
  }
  if (body.endsWith("/")) body += "**";
  const rooted = /^\.?\//.exec(body)?.[0] ?? "";
  body = body.slice(rooted.length);
  const tokens = globTokens(body, { extended: true });
  if (rooted === "" && !body.includes("/")) {
    const inName = (name: string) => globMatches(tokens, name);
    return {
      negated,
      matches: (_, name) => inName(name),
      isName: () => false,
      inName,
    };
  }
  const anchored = rooted === "" ? [ANY_FOLDER, ...tokens] : tokens;
  return {
    negated,
    matches: (path) => globMatches(anchored, path),
    isName: () => false,
    inName: () => false,
  };
}

const depthOf = (path: string): number => path.split("/").length;

/**
 * The files that match `query`, as a flat list: first those a plain term names exactly, shallowest first; then those
 * whose name matches every positive term; then the rest; otherwise in path order. Null when the query is blank. Terms
 * are separated by spaces and must all match; `!` excludes.
 */
export function fileSearchRows(input: {
  readonly files: readonly FileSummary[];
  readonly registry: readonly RegistryFolder[];
  readonly query: string;
}): readonly FileTreeRow[] | null {
  const { files, registry } = input;
  const query = input.query.trim().toLowerCase();
  if (query === "") return null;
  const terms = query
    .split(/\s+/)
    .map(compile)
    .filter((term) => term !== null);
  const folders = folderSet(files);
  // `depth` only orders the exact names; it is 0 for the others
  const found: { file: FileSummary; rank: number; depth: number }[] = [];
  for (const file of files) {
    // a path that is also a folder has no file row, as in the tree
    if (folders.has(file.path)) continue;
    const path = file.path.toLowerCase();
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (!terms.every((t) => t.matches(path, name) !== t.negated)) continue;
    const rank = terms.some((t) => !t.negated && t.isName(name))
      ? 0
      : terms.every((t) => t.negated || t.inName(name))
        ? 1
        : 2;
    found.push({ file, rank, depth: rank === 0 ? depthOf(path) : 0 });
  }
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.depth - b.depth ||
      compareNames(a.file.path, b.file.path),
  );
  return found.map(({ file }, i) =>
    fileRow(
      file,
      { level: 1, setSize: found.length, posInSet: i + 1, parent: null },
      registry,
    ),
  );
}
