// CreateSamplesheet, LinkSamplesheet and UnlinkSamplesheet (F-721, FI-13, AR-21): a samplesheet schema is linked by the
// `schema` key of a param's entry in nextflow_schema.json. Each command is one undo step.
import type {
  CreateSamplesheet,
  LinkSamplesheet,
  SchemaParamRow,
  TextEdit,
  TextPatch,
  UnlinkSamplesheet,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../../diagnostics/schema";
import { isManagedPath, MANAGED_DIR, newPathProblem } from "../../files/paths";
import { defaultWorkflowRef } from "../../navigation";
import { createProjector } from "../../projection/project";
import { formOf, readSchema, type SchemaDocument } from "../../schema/document";
import {
  removeSchemaKey,
  schemaKeyOf,
  schemaSteps,
  setSchemaKey,
} from "../../schema/link-edits";
import {
  entryParams,
  normaliseSchemaRef,
  recordForType,
} from "../../schema/samplesheet-links";
import { columnForField } from "../../schema/samplesheet-sync";
import { formFromOffers } from "../../schema/start";
import { rowForParam, withRow } from "../../schema/sync";
import {
  newSamplesheetText,
  newSchemaText,
  schemaEdits,
} from "../../schema/write";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

const refusal = (
  why: string,
  path: string,
  code: "invalid" | "not-found" = "invalid",
) => new EditRefusal(code, `${why} Nothing was changed.`, path);

const entryPathOf = (state: EditState): string =>
  defaultWorkflowRef(createProjector(state.model, state.catalogue).workflows())
    ?.path ?? "main.nf";

/** nextflow_schema.json as read; null when there is none. */
function rootSchema(state: EditState): SchemaDocument | null {
  const unreadable = refusal(
    `${SCHEMA_PATH} can't be read. Fix it in the Code view first.`,
    SCHEMA_PATH,
  );
  if (state.model.isBinary(SCHEMA_PATH)) throw unreadable;
  const file = state.model.file(SCHEMA_PATH)?.source;
  if (file === undefined) return null;
  const doc = file.language === "json" ? readSchema(file.text) : null;
  if (doc?.status !== "ok") throw unreadable;
  return doc;
}

/** The rules every samplesheet schema path follows. */
function checkSheetName(path: string): void {
  if (!path.endsWith(".json"))
    throw refusal(
      "A samplesheet schema is a JSON file, so its name ends in .json.",
      path,
    );
  if (path === SCHEMA_PATH)
    throw refusal(
      `${SCHEMA_PATH} describes the parameters, so it can't describe a samplesheet. Choose another file.`,
      path,
    );
}

function checkInProject(path: string): void {
  if (normaliseSchemaRef(path) !== path)
    throw refusal(`\`${path}\` isn't a path inside the project.`, path);
}

/** The params block, and `param` in it and in the schema; refuses a name neither has and an entry that isn't an object. */
function paramIn(state: EditState, doc: SchemaDocument | null, param: string) {
  const entryPath = entryPathOf(state);
  const block = entryParams(state.model, entryPath);
  const declared = block?.params.find((p) => p.name.name === param);
  const entries = doc?.params.filter((p) => p.name === param) ?? [];
  if (declared === undefined && entries.length === 0)
    throw refusal(
      `There is no parameter \`${param}\` in \`${entryPath}\` or ${SCHEMA_PATH}.`,
      SCHEMA_PATH,
      "not-found",
    );
  if (
    entries.length > 0 &&
    entries.every((e) => e.member.value.kind !== "object")
  )
    throw refusal(
      `The entry of \`${param}\` in ${SCHEMA_PATH} isn't an object. Fix it in the Code view first.`,
      SCHEMA_PATH,
    );
  return {
    entryPath,
    block,
    declared,
    inSchema: entries.length > 0,
    /** The `schema` value now; null when there is none. */
    value: doc ? schemaKeyOf(doc, param) : null,
  };
}

const names = (value: string, path: string): boolean =>
  normaliseSchemaRef(value) === path;

const taken = (param: string, value: string) =>
  refusal(
    `--\`${param}\` already uses \`${value}\`. Unlink it first.`,
    SCHEMA_PATH,
  );

/** A new entry that links `path`: nf-schema wants `format: file-path` on a string with `schema`. */
const linkedRow = (
  row: SchemaParamRow,
  path: string,
): SchemaParamRow & { readonly schema: string } => ({
  ...row,
  format: row.type === "string" && row.format === "" ? "file-path" : row.format,
  schema: path,
});

/** The patch that makes `param` name `path`, taking the key off `from` in the same edit. */
function linkPatch(
  state: EditState,
  doc: SchemaDocument | null,
  info: ReturnType<typeof paramIn>,
  param: string,
  path: string,
  from?: string,
): TextPatch {
  const { block, declared } = info;
  const rows = block?.params.map((p) => rowForParam(block.file, p)) ?? [];
  if (doc === null) {
    const form = formFromOffers(
      rows.map((r) => (r.name === param ? linkedRow(r, path) : r)),
    );
    return { kind: "create", path: SCHEMA_PATH, text: newSchemaText(form) };
  }
  const steps: ((d: SchemaDocument) => TextEdit[])[] = [];
  if (from !== undefined)
    steps.push((d) => removeSchemaKey(d, from) as TextEdit[]);
  if (info.inSchema)
    steps.push((d) => setSchemaKey(d, param, path) as TextEdit[]);
  else {
    const row = rowForParam(
      (block as NonNullable<typeof block>).file,
      declared as NonNullable<typeof declared>,
    );
    steps.push((d) => schemaEdits(d, withRow(formOf(d), linkedRow(row, path))));
  }
  return { kind: "edit", path: SCHEMA_PATH, edits: schemaSteps(doc, steps) };
}

export function createSamplesheet(
  state: EditState,
  command: CreateSamplesheet,
): TextPatch[] {
  const { param, path } = command;
  checkSheetName(path);
  const problem = newPathProblem(path, state.model.tree);
  if (problem !== null) throw refusal(problem, path);
  checkInProject(path);
  const doc = rootSchema(state);
  const info = paramIn(state, doc, param);
  if (info.value !== null && !names(info.value, path))
    throw taken(param, info.value);
  let text = newSamplesheetText([]);
  if (command.columns === "record") {
    const { block, declared, entryPath } = info;
    const record =
      block && declared?.type
        ? recordForType(
            state.model,
            entryPath,
            block.file.text.slice(
              declared.type.range.start,
              declared.type.range.end,
            ),
          )
        : null;
    const source = record && state.model.file(record.path)?.source;
    if (record === null || source?.language !== "nextflow")
      throw refusal(
        `--\`${param}\` isn't a channel of records, so there are no columns to copy. Start blank instead.`,
        entryPath,
      );
    text = newSamplesheetText(
      record.def.fields.flatMap((f) =>
        f.type === null
          ? []
          : [
              columnForField(
                f.name.name,
                source.text.slice(f.type.range.start, f.type.range.end),
              ),
            ],
      ),
    );
  }
  const sheet: TextPatch = { kind: "create", path, text };
  // the param names this file already: only the file was missing
  return info.value === null
    ? [sheet, linkPatch(state, doc, info, param, path)]
    : [sheet];
}

export function linkSamplesheet(
  state: EditState,
  command: LinkSamplesheet,
): TextPatch[] {
  const { param, path, from } = command;
  checkSheetName(path);
  checkInProject(path);
  if (state.model.file(path) === undefined)
    throw refusal(`\`${path}\` doesn't exist.`, path, "not-found");
  if (isManagedPath(path))
    throw refusal(
      `nf-builder keeps ${MANAGED_DIR}/ up to date itself. Choose another file.`,
      path,
    );
  const doc = rootSchema(state);
  const info = paramIn(state, doc, param);
  if (from !== undefined) {
    const value = doc ? schemaKeyOf(doc, from) : null;
    if (from === param || value === null || !names(value, path))
      throw refusal(`--\`${from}\` doesn't use \`${path}\`.`, SCHEMA_PATH);
  }
  if (info.value !== null) {
    if (names(info.value, path))
      throw refusal(`--\`${param}\` already uses \`${path}\`.`, SCHEMA_PATH);
    throw taken(param, info.value);
  }
  return [linkPatch(state, doc, info, param, path, from)];
}

export function unlinkSamplesheet(
  state: EditState,
  command: UnlinkSamplesheet,
): TextPatch[] {
  const { param } = command;
  const doc = rootSchema(state);
  const edits = doc ? removeSchemaKey(doc, param) : null;
  if (edits === null) {
    // an entry that isn't an object gets its own message
    if (doc?.params.some((p) => p.name === param)) paramIn(state, doc, param);
    throw refusal(
      `--\`${param}\` has no samplesheet.`,
      SCHEMA_PATH,
      "not-found",
    );
  }
  return [{ kind: "edit", path: SCHEMA_PATH, edits }];
}
