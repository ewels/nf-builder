// The call of an included pipeline, shared by Include pipeline's two routes (F-314, F-414, UX-15, ADR 0076, ADR 0128):
// the three names it takes, the nested params block as rows, and the commands that include, declare and call it.
import type {
  EditCommand,
  ParamRow,
  ParamsBlock,
  SchemaParamRow,
  ScriptSourceFile,
  WorkflowTarget,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "./diagnostics/schema";
import type { EditState } from "./edit/apply";
import { paramRows } from "./edit/commands/params-outputs";
import { builtinNames } from "./edit/names";
import { formOf, readSchema } from "./schema/document";
import { rowForParam, withRow } from "./schema/sync";
import { createSourceFile } from "./source/source-file";

export interface PipelineNames {
  /** GREETINGS, GREETINGS_2: the upper-cased folder or file stem. */
  readonly workflow: string;
  /** greetings, greetings_2: null when the pipeline has no params block or the call isn't in the entry workflow. */
  readonly param: string | null;
  /** GreetingsParams, Greetings2Params: PascalCase of `param` + "Params"; null with `param`. */
  readonly type: string | null;
}

/** One param of the nested pipeline's params block. */
export interface NestedParam {
  readonly name: string;
  readonly type: string;
  /** The default as source text; null for none. */
  readonly value: string | null;
  /** No default: Nextflow fails at the call when nothing supplies a value. */
  readonly required: boolean;
}

/** `greet` for `pipelines/greet/main.nf`, `tally` for `pipelines/tally.nf`: the stem a pipeline's names start from. */
export function pipelineStem(path: string): string {
  const parts = path.replace(/\.nf$/, "").split("/");
  const stem =
    parts.at(-1) === "main" ? (parts.at(-2) ?? "main") : parts.at(-1);
  return stem ?? "pipeline";
}

const identifier = (stem: string, pattern: RegExp): string => {
  const clean = stem.replace(pattern, "_");
  return /^[0-9]/.test(clean) ? `_${clean}` : clean;
};

/** `nf_greet` gives `NfGreetParams`, `greetings_2` gives `Greetings2Params`; a stem with no letter first gets `Pipeline`. */
function typeAlias(param: string): string {
  const pascal = param
    .split("_")
    .filter((part) => part !== "")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  return `${/^[A-Z]/.test(pascal) ? "" : "Pipeline"}${pascal}Params`;
}

/**
 * Picks the three names together: the smallest suffix (none, _2, _3, ...) free for all three among the caller's params,
 * bindings (includes, processes, workflows, agents, functions, records, enums) and the pack's built-in names. `taken`
 * holds names the config declarations add (4.15).
 */
export function pipelineNames(
  state: EditState,
  caller: WorkflowTarget,
  stem: string,
  hasParams: boolean,
  taken: ReadonlySet<string> = new Set(),
): PipelineNames {
  const withParam = hasParams && caller.workflow === null;
  const builtins = builtinNames(state.catalogue);
  const source = state.model.file(caller.path)?.source;
  const used = new Set<string>(taken);
  if (source?.language === "nextflow")
    for (const row of paramRows(source)) used.add(row.name);
  const isTaken = (name: string) =>
    used.has(name) ||
    builtins.has(name) ||
    state.model.lookup(caller.path, name) !== undefined;
  const workflowBase = identifier(stem, /[^A-Za-z0-9_]/g).toUpperCase();
  const paramBase = identifier(stem.toLowerCase(), /[^a-z0-9_]/g);
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : `_${n}`;
    const workflow = `${workflowBase}${suffix}`;
    if (!withParam) {
      if (!isTaken(workflow)) return { workflow, param: null, type: null };
      continue;
    }
    const param = `${paramBase}${suffix}`;
    const type = typeAlias(param);
    if (!isTaken(workflow) && !isTaken(param) && !isTaken(type))
      return { workflow, param, type };
  }
}

/** The nested params block as rows: name, type text, default text or null, required. */
export function nestedParams(source: ScriptSourceFile): readonly NestedParam[] {
  return paramRows(source).map((row) => ({
    name: row.name,
    type: row.type,
    value: row.value,
    required: row.value === null,
  }));
}

/** The record call of ADR 0076 for a named workflow, which can't declare params: none, the required ones as null, or the first default. */
function recordArguments(
  source: ScriptSourceFile,
  params: readonly NestedParam[],
): { text: string | undefined; fill: string[] } {
  if (params.length === 0) return { text: undefined, fill: [] };
  const required = params.filter((p) => p.required);
  if (required.length > 0)
    return {
      text: `record(${required.map((p) => `${p.name}: null`).join(", ")})`,
      fill: required.map((p) => p.name),
    };
  const first = params[0] as NestedParam;
  const block = source.ast?.body.find((i) => i.kind === "ParamsBlock");
  const value =
    block?.kind === "ParamsBlock" ? block.params[0]?.defaultValue : null;
  const literal =
    value && ["String", "Number", "Boolean", "Null"].includes(value.kind)
      ? source.text.slice(value.range.start, value.range.end)
      : "null";
  return { text: `record(${first.name}: ${literal})`, fill: [] };
}

const OBJECT_ROW = (name: string): SchemaParamRow => ({
  origin: null,
  name,
  type: "object",
  default: null,
  description: "",
  helpText: "",
  enum: null,
  pattern: "",
  format: "",
  required: false,
  hidden: false,
  editable: true,
});

/** The schema row a declared params row (4.15) gets: what schema sync would offer for `name: Type = value`. */
function declaredRow(state: EditState, row: ParamRow): SchemaParamRow | null {
  const text = `nextflow.enable.types = true\n\nparams {\n    ${row.name}: ${row.type}${row.value === null ? "" : ` = ${row.value}`}\n}\n`;
  const parsed = createSourceFile("schema-row.nf", text, state.parser);
  if (parsed.language !== "nextflow") return null;
  const block = parsed.ast?.body.find(
    (i): i is ParamsBlock => i.kind === "ParamsBlock",
  );
  const param = block?.params[0];
  return param ? rowForParam(parsed, param) : null;
}

/**
 * With a root `nextflow_schema.json`, the entries for the new params: schema sync (ADR 0092) would flag them as missing.
 * The record-typed folder param is an `object` (F-414, ADR 0128); the declared ones (4.15) get their scalar type. No new
 * file, none when the file isn't readable JSON, and none for a param the schema has.
 */
function schemaCommand(
  state: EditState,
  param: string | null,
  extra: readonly ParamRow[],
): EditCommand | null {
  const file = state.model.file(SCHEMA_PATH)?.source;
  if (file?.language !== "json") return null;
  const doc = readSchema(file.text);
  if (doc.status !== "ok") return null;
  let form = formOf(doc);
  const has = (name: string) =>
    [...form.groups.flatMap((g) => g.params), ...form.ungrouped].some(
      (r) => r.name === name,
    );
  let added = false;
  const rows: (SchemaParamRow | null)[] = [
    ...(param === null ? [] : [OBJECT_ROW(param)]),
    ...extra.map((r) => declaredRow(state, r)),
  ];
  for (const row of rows) {
    if (row === null || has(row.name)) continue;
    form = withRow(form, row);
    added = true;
  }
  return added ? { kind: "updateSchema", path: SCHEMA_PATH, form } : null;
}

export interface PipelineCallRequest {
  readonly target: WorkflowTarget;
  /** The include source, relative to the caller. */
  readonly source: string;
  readonly entry: ScriptSourceFile;
  readonly names: PipelineNames;
  /** Params declared for included configs (4.15), after the folder's. */
  readonly extra?: readonly ParamRow[];
  /** The script whose params block gets the rows: the target's by default; for a named workflow, the project's entry script. */
  readonly paramsPath?: string;
}

/** What the summary says about setting the params: `` or ` Set its params with --greetings.<name>, such as --greetings.names. It requires names.`. */
function paramsHint(
  param: string | null,
  nested: readonly NestedParam[],
): string {
  const first = nested[0];
  if (param === null || !first) return "";
  let hint = ` Set its params with --${param}.<name>, such as --${param}.${first.name}.`;
  const required = nested.filter((p) => p.required).map((p) => p.name);
  if (required.length > 0) hint += ` It requires ${required.join(", ")}.`;
  return hint;
}

/**
 * `[AddInclude (paramsAlias when names.type), UpdateParams (existing rows + `param: Type` + `extra`) when a row is added,
 * UpdateSchema when the project has a schema to extend, AddCall(NAME, `params.<param>` | nothing | ADR 0076's record in a
 * named workflow)]`, the summary sentence, and its two parts: where the call went and the hint after it.
 */
export function pipelineCallCommands(
  state: EditState,
  request: PipelineCallRequest,
): { commands: EditCommand[]; summary: string; where: string; hint: string } {
  const { target, source, entry, names, extra = [] } = request;
  const paramsPath = request.paramsPath ?? target.path;
  const { workflow, param, type } = names;
  const nested = nestedParams(entry);
  const where = target.workflow
    ? `workflow ${target.workflow}`
    : "the entry workflow";
  const commands: EditCommand[] = [
    {
      kind: "addInclude",
      caller: target.path,
      name: "workflow",
      alias: workflow,
      ...(type === null ? {} : { paramsAlias: type }),
      source,
    },
  ];
  const done = (hint: string) => ({
    commands,
    summary: `Included pipeline ${workflow} and added a call to ${where}.${hint}`,
    where,
    hint,
  });
  const rows: ParamRow[] = [
    ...(param !== null && type !== null
      ? [{ origin: null, name: param, type, value: null }]
      : []),
    ...extra,
  ];
  if (rows.length > 0) {
    const caller = state.model.file(paramsPath)?.source;
    const existing = caller?.language === "nextflow" ? paramRows(caller) : [];
    commands.push({
      kind: "updateParams",
      path: paramsPath,
      params: [...existing, ...rows],
    });
    const schema = schemaCommand(state, param, extra);
    if (schema) commands.push(schema);
  }
  if (param !== null) {
    commands.push({
      kind: "addCall",
      target,
      callee: workflow,
      arguments: `params.${param}`,
    });
    return done(paramsHint(param, nested));
  }
  // a named workflow can't declare params; a pipeline with none is called with nothing
  const args =
    target.workflow === null ? undefined : recordArguments(entry, nested);
  commands.push({
    kind: "addCall",
    target,
    callee: workflow,
    ...(args?.text === undefined ? {} : { arguments: args.text }),
  });
  let hint = "";
  if (args && args.fill.length > 0)
    hint += ` Fill in ${args.fill.join(", ")} on the call.`;
  if (args?.text !== undefined)
    hint +=
      " Include it in the entry workflow to set its params from the command line.";
  return done(hint);
}
