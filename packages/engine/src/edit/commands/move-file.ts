// MoveFile (F-303, LA-12): a file, or every file under a folder, gets a new path. The include sources that named a moved
// script are rewritten in the includers and in the moved scripts, so the project resolves exactly as before. The inverse
// is the delete and create patches of the move, so an undo restores paths and bytes. Config includes follow the same
// rule (F-313): `includeConfig` resolves against the including config file. The root main.nf and registry module
// folders don't move (ADR 0075).
import type {
  Expression,
  MoveFile,
  Range,
  TextEdit,
  TextPatch,
} from "@nf-builder/lang-core";
import {
  isManagedPath,
  newPathProblem,
  protectedPathReason,
} from "../../files/paths";
import { registryFolders } from "../../files/registry";
import type { EditState } from "../apply";
import { relativeSource, resolveSource } from "../names";
import { EditRefusal } from "../refusal";

const MANAGED = "nf-builder keeps .nf-builder/ up to date itself.";

/** `(expression)` is the expression. */
const unwrapped = (source: Expression): Expression => {
  let e = source;
  while (e.kind === "Parenthesized") e = e.expression;
  return e;
};

/** The project path of `"${projectDir}/x/y.config"` (or `baseDir`); null for any other expression. */
function projectDirPath(source: Expression): string | null {
  const e = unwrapped(source);
  if (e.kind !== "GString") return null;
  const [first, ...rest] = e.parts;
  const variable =
    first?.kind === "Interpolation" ? first.expression : undefined;
  if (
    variable?.kind !== "Variable" ||
    (variable.name !== "projectDir" && variable.name !== "baseDir")
  )
    return null;
  if (!rest.every((part) => part.kind === "GStringText")) return null;
  return resolveSource(
    "x",
    rest
      .map((part) => (part.kind === "GStringText" ? part.value : ""))
      .join(""),
  );
}

/** The source literal's replacement, keeping the quote the file used. */
const literal = (written: string, source: string): string => {
  const quote = written.startsWith('"') ? '"' : "'";
  return `${quote}${source}${quote}`;
};

export function moveFile(state: EditState, command: MoveFile): TextPatch[] {
  return movePatches(state, command.path, command.newPath, false);
}

/**
 * The patches that move `path` to `newPath`. With `copy`, the folder is a registry module being made local (F-506,
 * ADR 0091): it may move although it is registry content, includes that name it by registry reference now name the
 * copy by path, and its top `.module-info` is dropped.
 */
export function movePatches(
  state: EditState,
  path: string,
  newPath: string,
  copy: boolean,
): TextPatch[] {
  const { model } = state;
  const paths = model.allPaths();
  const moved = paths.includes(path)
    ? [path]
    : paths.filter((p) => p.startsWith(`${path}/`));
  if (moved.length === 0)
    throw new EditRefusal(
      "not-found",
      `There is no file or folder ${path}.`,
      path,
    );
  if (newPath === path)
    throw new EditRefusal("invalid", `${path} is already there.`, path);
  if (newPath.startsWith(`${path}/`))
    throw new EditRefusal("invalid", `${path} can't move into itself.`, path);
  if (isManagedPath(path) || isManagedPath(newPath))
    throw new EditRefusal("invalid", `${MANAGED} Choose another path.`, path);
  const target = (p: string): string =>
    p === path ? newPath : `${newPath}${p.slice(path.length)}`;
  for (const p of moved) {
    const problem = newPathProblem(target(p), model.tree);
    if (problem !== null) throw new EditRefusal("invalid", problem, target(p));
  }
  const reason = copy
    ? null
    : protectedPathReason(
        path,
        registryFolders(paths, model.rules, model.tree),
        "move",
        newPath,
      );
  if (reason !== null) throw new EditRefusal("invalid", reason, path);
  const movedSet = new Set(moved);
  const mapped = (p: string): string => (movedSet.has(p) ? target(p) : p);

  // the edits to include sources, by file as it is now
  const edits = new Map<string, TextEdit[]>();
  const add = (file: string, range: Range, text: string) => {
    const list = edits.get(file) ?? [];
    list.push({ start: range.start, end: range.end, text });
    edits.set(file, list);
  };
  const rewrite = (file: string): void => {
    const model_ = model.file(file);
    if (!model_) return;
    for (const include of model_.includes) {
      if (include.target.kind !== "file") continue;
      const to = include.target.path;
      if (!movedSet.has(file) && !movedSet.has(to)) continue;
      if (include.kind === "script") {
        if (model_.source.language !== "nextflow") continue;
        const { range, text, value } = include.node.source;
        if (include.target.module !== null && copy && movedSet.has(to)) {
          // the copy is a local module now: includes from outside it name it by path
          if (movedSet.has(file)) continue;
          add(file, range, literal(text, relativeSource(file, mapped(to))));
          continue;
        }
        if (include.target.module !== null) {
          // a registry reference stays as written while it still resolves to the same module from the new place
          const again = model.rules.scriptInclude(
            mapped(file),
            value,
            model.tree,
          );
          if (again.kind === "file" && again.path === to) continue;
          throw new EditRefusal(
            "invalid",
            `${file} includes the registry module ${include.target.module}, which wouldn't resolve from ${mapped(file)}. Edit the include in the Code view first.`,
            file,
          );
        }
        const after = relativeSource(mapped(file), mapped(to));
        if (relativeSource(file, to) !== after)
          add(file, range, literal(text, after));
        continue;
      }
      const source = unwrapped(include.node.source);
      if (source.kind !== "String") continue;
      const scheme = /^file:(\/\/)?/i.exec(source.value);
      if (scheme) {
        // a file: source names the path from the project's top, wherever the including file is
        if (movedSet.has(to))
          add(
            file,
            source.range,
            literal(source.text, `${scheme[0]}${mapped(to)}`),
          );
        continue;
      }
      const after = relativeSource(mapped(file), mapped(to));
      if (relativeSource(file, to) === after) continue;
      // `includeConfig 'other.config'` has no `./`; keep it that way unless the path now climbs
      const plain =
        !source.value.startsWith("./") && !source.value.startsWith("../");
      add(
        file,
        source.range,
        literal(
          source.text,
          plain && after.startsWith("./") ? after.slice(2) : after,
        ),
      );
    }
  };
  // a config that names a moved file through an expression can't be rewritten
  for (const file of paths) {
    const model_ = model.file(file);
    if (model_?.source.language !== "config") continue;
    for (const include of model_.includes) {
      if (include.kind !== "config" || include.target.kind !== "external")
        continue;
      const named = projectDirPath(include.node.source);
      if (named !== null && movedSet.has(named))
        throw new EditRefusal(
          "invalid",
          `${file} includes ${named} through an expression nf-builder can't rewrite. Edit it in the Code view first.`,
          file,
        );
    }
  }
  // the moved scripts, and every script outside the move that includes one of them
  const rewritten = new Set(moved);
  for (const p of moved)
    for (const dependant of model.dependants(p)) rewritten.add(dependant);
  for (const file of rewritten) rewrite(file);

  const patches: TextPatch[] = [];
  const unmoved = new Map<string, TextEdit[]>();
  for (const [file, list] of edits) {
    const sorted = list
      .filter((e, i, all) => all.findIndex((o) => o.start === e.start) === i)
      .sort((a, b) => a.start - b.start);
    if (movedSet.has(file)) unmoved.set(file, sorted);
    else patches.push({ kind: "edit", path: file, edits: sorted });
  }
  for (const p of moved) {
    const bytes = model.bytes(p);
    if (bytes) {
      patches.push({ kind: "delete", path: p });
      patches.push({ kind: "create", path: target(p), bytes });
      continue;
    }
    let text = model.file(p)?.source.text ?? "";
    for (const e of [...(unmoved.get(p) ?? [])].reverse())
      text = text.slice(0, e.start) + e.text + text.slice(e.end);
    patches.push({ kind: "delete", path: p });
    if (copy && p === `${path}/.module-info`) continue;
    patches.push({ kind: "create", path: target(p), text });
  }
  return patches;
}
