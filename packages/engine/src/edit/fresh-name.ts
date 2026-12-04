import type { ScriptCatalogue } from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import {
  builtinNames,
  moduleDirectory,
  namesInWorkflow,
  subworkflowDirectory,
} from "./names";

export interface FreshNameRequest {
  readonly kind: "process" | "workflow";
  readonly caller: string;
}

/** A name for any palette add (F-314); `base` is a pipeline's alias before any number. */
export interface PaletteNameRequest {
  readonly kind: PaletteNameKind;
  readonly caller: string;
  /** `pipeline`: the alias before any number, the upper-cased folder or file name (F-314). */
  readonly base?: string;
}

/** Everything a palette add names (F-314): definitions in their own files, and names inside the caller's script. */
export type PaletteNameKind =
  | "process"
  | "workflow"
  | "exec-process"
  | "agent"
  | "record"
  | "enum"
  | "function"
  | "param"
  | "output"
  | "pipeline";

/** Default names of a definition added from the palette (F-301); a number follows when they are taken. */
export const NEW_NAME_BASE: Record<"process" | "workflow", string> = {
  process: "NEW_PROCESS",
  workflow: "NEW_WORKFLOW",
};

/** The names the other palette items start from (F-314). */
const PALETTE_NAME_BASE: Record<
  Exclude<PaletteNameKind, "process" | "workflow" | "pipeline">,
  string
> = {
  "exec-process": "NEW_EXEC_PROCESS",
  agent: "NEW_AGENT",
  record: "NewRecord",
  enum: "NewEnum",
  function: "new_function",
  param: "new_param",
  output: "new_output",
};

/**
 * A name `CreateProcess` or `CreateWorkflow` accepts: not in the caller's scope, not a builtin, and its lower-cased
 * directory holds nothing (so a differently-cased sibling doesn't count as free).
 */
export function freshDefinitionName(
  model: ProjectModel,
  catalogue: ScriptCatalogue,
  request: FreshNameRequest,
): string {
  const builtins = builtinNames(catalogue);
  const paths = model.allPaths().map((p) => p.toLowerCase());
  const directory =
    request.kind === "process" ? moduleDirectory : subworkflowDirectory;
  const isTaken = (name: string) =>
    builtins.has(name) ||
    model.lookup(request.caller, name) !== undefined ||
    paths.some((p) => p.startsWith(`${directory(name)}/`));
  const base = NEW_NAME_BASE[request.kind];
  if (!isTaken(base)) return base;
  for (let n = 2; ; n++) if (!isTaken(`${base}_${n}`)) return `${base}_${n}`;
}

/** The names a script already uses for `kind`, besides what its scope binds: params, outputs and entry workflow names. */
function usedNames(model: ProjectModel, caller: string, kind: PaletteNameKind) {
  const used = new Set<string>();
  const ast = model.file(caller)?.source.ast;
  if (ast?.kind !== "Script") return used;
  for (const item of ast.body) {
    if (kind === "param" && item.kind === "ParamsBlock")
      for (const p of item.params) used.add(p.name.name);
    if (kind === "output") {
      if (item.kind === "OutputBlock")
        for (const o of item.outputs) used.add(o.name.name);
      if (item.kind === "Workflow" && item.name === null) {
        for (const n of namesInWorkflow(item)) used.add(n);
        for (const e of item.publishers?.items ?? []) used.add(e.name.name);
      }
    }
  }
  return used;
}

/**
 * A default name for any palette add (F-314): `freshDefinitionName` for a process or workflow; otherwise the kind's
 * base name, then `_2`, `_3`, until it is free in the caller's scope (and, for a param or output, among the script's own).
 */
export function freshPaletteName(
  model: ProjectModel,
  catalogue: ScriptCatalogue,
  request: PaletteNameRequest,
): string {
  const { kind } = request;
  if (kind === "process" || kind === "workflow")
    return freshDefinitionName(model, catalogue, {
      kind,
      caller: request.caller,
    });
  const builtins = builtinNames(catalogue);
  const used = usedNames(model, request.caller, kind);
  const paths = model.allPaths().map((p) => p.toLowerCase());
  const isTaken = (name: string) =>
    used.has(name) ||
    (kind !== "param" && kind !== "output" && builtins.has(name)) ||
    (kind !== "param" &&
      kind !== "output" &&
      model.lookup(request.caller, name) !== undefined) ||
    ((kind === "exec-process" || kind === "agent") &&
      paths.some((p) => p.startsWith(`${moduleDirectory(name)}/`)));
  const base =
    kind === "pipeline"
      ? (request.base ?? "PIPELINE")
      : PALETTE_NAME_BASE[kind];
  if (!isTaken(base)) return base;
  for (let n = 2; ; n++) if (!isTaken(`${base}_${n}`)) return `${base}_${n}`;
}
