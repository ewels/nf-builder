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

/** The project path of `"${projectDir}/x/y.config"`; null for any other expression. */
function projectDirPath(source: Expression): string | null {
  if (source.kind !== "GString") return null;
  const [first, ...rest] = source.parts;
  const variable =
    first?.kind === "Interpolation" ? first.expression : undefined;
  if (variable?.kind !== "Variable" || variable.name !== "projectDir")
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
  const { path, newPath } = command;
  const { model } = state;
  const paths = model.paths();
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
  const reason = protectedPathReason(
    path,
    registryFolders(paths, model.rules, model.tree),
    "move",
  );
  if (reason !== null) throw new EditRefusal("invalid", reason, path);
  const movedSet = new Set(moved);
  const mapped = (p: string): string => (movedSet.has(p) ? target(p) : p);

  // the edits to include sources, by file as it is now
  const edits = new Map<string, TextEdit[]>();
  const add = (
    file: string,
    source: { range: Range },
    after: string,
    written: string,
  ) => {
    const list = edits.get(file) ?? [];
    list.push({
      start: source.range.start,
      end: source.range.end,
      text: literal(written, after),
    });
    edits.set(file, list);
  };
  const rewrite = (file: string): void => {
    const model_ = model.file(file);
    if (!model_) return;
    for (const include of model_.includes) {
      if (include.target.kind !== "file") continue;
      const to = include.target.path;
      if (!movedSet.has(file) && !movedSet.has(to)) continue;
      const before = relativeSource(file, to);
      const after = relativeSource(mapped(file), mapped(to));
      if (before === after) continue;
      if (include.kind === "script") {
        if (model_.source.language !== "nextflow") continue;
        const { range, text } = include.node.source;
        add(file, { range }, after, text);
      } else {
        const source = include.node.source;
        if (source.kind !== "String") continue;
        // `includeConfig 'other.config'` has no `./`; keep it that way unless the path now climbs
        const plain =
          !source.value.startsWith("./") && !source.value.startsWith("../");
        add(
          file,
          source,
          plain && after.startsWith("./") ? after.slice(2) : after,
          source.text,
        );
      }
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
    let text = model.file(p)?.source.text ?? "";
    for (const e of [...(unmoved.get(p) ?? [])].reverse())
      text = text.slice(0, e.start) + e.text + text.slice(e.end);
    patches.push({ kind: "delete", path: p });
    patches.push({ kind: "create", path: target(p), text });
  }
  return patches;
}
