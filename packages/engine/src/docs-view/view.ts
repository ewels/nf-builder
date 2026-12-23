// The Docs site page's preview as data (F-726, UX-80 to UX-83, FI-45, ADR 0139).
import {
  type Declaration,
  type DocsTarget,
  type FunctionDef,
  type LegacyProcess,
  type ParsedDoc,
  parseDocComment,
  type ScriptCatalogue,
  type ScriptSourceFile,
  type SourceFile,
  type TypedName,
  type TypedProcess,
  unnamedReturn,
  type WorkflowDef,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../diagnostics/schema";
import type { EditState } from "../edit/apply";
import { registryFoldersOf } from "../files/registry";
import { legacyInputName, legacyProcessForm } from "../form/read-legacy";
import { docComment, processForm } from "../form/read-process";
import { workflowForm } from "../form/read-workflow";
import { manifestName } from "../metro/title";
import { readModuleSpec } from "../module-spec/read";
import {
  member,
  readSchema,
  type SchemaDocument,
  stringOf,
} from "../schema/document";
import type { JsonObject } from "../schema/json-tree";
import { legacyInputOnSite, typedTypeOnSite } from "./on-site";
import type {
  DocsDeclaration,
  DocsField,
  DocsGroup,
  DocsParam,
  DocsRow,
  DocsSpan,
  DocsView,
} from "./types";

export type DocsKind = DocsDeclaration["kind"];

/** The tag a row is described by. */
type TagRef =
  | { readonly kind: "param"; readonly name: string }
  | { readonly kind: "return"; readonly name: string | null };

export interface ReadRow {
  readonly name: string;
  readonly type: string;
  /** Null: no tag can name this row. */
  readonly tag: TagRef | null;
  readonly text: string;
  readonly onSite: boolean;
}

export interface ReadDeclaration {
  readonly description: string;
  readonly inputs: readonly ReadRow[];
  readonly outputs: readonly ReadRow[];
}

export const REGISTRY_LOCK =
  "This is a registry module, so its text is read-only.";
export const twiceLock = (name: string | null): string =>
  `Two declarations here are called ${name ?? "the entry workflow"}, so this can only be edited in code.`;

export const kindOf = (d: Declaration): DocsKind | null =>
  d.kind === "Process"
    ? "process"
    : d.kind === "Workflow"
      ? "workflow"
      : d.kind === "Function"
        ? "function"
        : null;

export const nameOf = (d: Declaration): string | null =>
  d.kind === "Process" || d.kind === "Function" || d.kind === "Workflow"
    ? (d.name?.name ?? null)
    : null;

/** The script at `path` when it parsed with no problem. */
export function parsedScript(
  source: SourceFile | undefined,
): ScriptSourceFile | null {
  if (
    source?.language !== "nextflow" ||
    source.ast === null ||
    source.problems.length > 0
  )
    return null;
  const script = source as ScriptSourceFile;
  return script.ast?.body.some((i) => i.kind === "Unparsed") ? null : script;
}

/** The processes, workflows and functions of a script, in source order. */
export const documented = (file: ScriptSourceFile): Declaration[] =>
  (file.ast?.body ?? []).filter(
    (i): i is Declaration =>
      i.kind === "Process" || i.kind === "Workflow" || i.kind === "Function",
  );

/**
 * The text of the unnamed `@return`, spacing kept: nf-docs' reading of `@return The file` as a tag called `The` is put
 * back together from the line.
 */
export function unnamedText(doc: ParsedDoc, names: readonly string[]): string {
  const entry = unnamedReturn(doc, names);
  if (!entry) return "";
  if (entry.name === null) return entry.text;
  const [first = "", ...rest] = entry.lines;
  return [first.replace(/^@returns?\s+/, ""), ...rest.map((l) => l.trim())]
    .join(" ")
    .trim();
}

/** The offsets of a comment's raw lines `first` to `last`. */
function linesSpan(
  text: string,
  start: number,
  { first, last }: { readonly first: number; readonly last: number },
): DocsSpan["range"] {
  const lines = text.split("\n");
  const offset = (index: number) =>
    lines.slice(0, index).reduce((n, line) => n + line.length + 1, start);
  return {
    start: offset(first),
    end: offset(last) + (lines[last] ?? "").replace(/\r$/, "").length,
  };
}

const unquoted = (arg: string): string =>
  arg.replace(/^(['"])(.*?)\1.*$/s, "$2");

const paramRow = (
  name: string,
  type: string,
  text: string,
  onSite: boolean,
): ReadRow => ({
  name,
  type,
  tag: { kind: "param", name },
  text,
  onSite,
});

const codeRow = (text: string): ReadRow => ({
  name: text,
  type: "",
  tag: null,
  text: "",
  onSite: false,
});

/** An output's row: a tag names it by its name, or it is the only unnamed one. */
const returnRow = (
  name: string,
  type: string,
  text: string,
  onSite: boolean,
  unnamed: number,
): ReadRow => ({
  name,
  type,
  tag:
    name !== ""
      ? { kind: "return", name }
      : unnamed === 1
        ? { kind: "return", name: null }
        : null,
  text,
  onSite,
});

const paramText = (doc: ParsedDoc, name: string): string =>
  doc.params.find((e) => e.name === name)?.text ?? "";

const wrapped = (type: string, nullable: boolean): string =>
  nullable ? `${type}?` : type;

function readTyped(
  file: ScriptSourceFile,
  process: TypedProcess,
  catalogue: ScriptCatalogue,
  records: ReadonlySet<string>,
  doc: ParsedDoc,
): ReadDeclaration {
  const form = processForm(file, process, catalogue);
  // nf-docs stops reading the inputs after the first record
  let afterRecord = false;
  const inputs = (process.inputs?.items ?? []).flatMap((item, i): ReadRow[] => {
    const row = form.inputs[i];
    if (row?.kind === "record") {
      const fields = row.fields.map((f) => {
        const type = wrapped(f.type, f.nullable ?? false);
        return paramRow(
          f.name,
          type,
          f.description ?? "",
          !afterRecord && typedTypeOnSite(type),
        );
      });
      afterRecord = true;
      return fields;
    }
    if (row?.kind === "named") {
      const type = wrapped(row.type, row.nullable ?? false);
      const record = records.has(row.type);
      const onSite = !afterRecord && !record && typedTypeOnSite(type);
      if (record) afterRecord = true;
      return [paramRow(row.name, type, row.description, onSite)];
    }
    if (item.kind === "TupleInput")
      return item.components.map((c: TypedName) => {
        const name = c.name.name;
        const type = c.type
          ? file.text.slice(c.type.range.start, c.type.range.end)
          : "";
        return paramRow(name, type, paramText(doc, name), false);
      });
    return row?.kind === "code" ? [codeRow(row.text)] : [];
  });
  const unnamed = form.outputs.filter((o) => o.name === "").length;
  const names = form.outputs.map((o) => o.name);
  const outputs = form.outputs.map((o) =>
    returnRow(
      o.name,
      o.type,
      o.name === "" ? unnamedText(doc, names) : o.description,
      typedTypeOnSite(o.type),
      unnamed,
    ),
  );
  return { description: doc.description, inputs, outputs };
}

function readLegacy(
  file: ScriptSourceFile,
  process: LegacyProcess,
  catalogue: ScriptCatalogue,
  doc: ParsedDoc,
): ReadDeclaration {
  const form = legacyProcessForm(file, process, catalogue);
  const inputs = form.inputs.flatMap((row): ReadRow[] => {
    if (row.kind !== "qualified") return [codeRow(row.text)];
    const onSite = legacyInputOnSite(row.qualifier, row.arg);
    const line = (
      name: string,
      fallback: string,
      type: string,
      text: string,
    ): ReadRow =>
      name === ""
        ? { name: fallback, type, tag: null, text: "", onSite }
        : paramRow(name, type, text, onSite);
    if (row.qualifier === "tuple")
      return row.components.map((c) => {
        const name = legacyInputName({ ...c, components: [] });
        return line(name, unquoted(c.arg), c.qualifier, paramText(doc, name));
      });
    return [
      line(
        legacyInputName(row),
        unquoted(row.arg) || row.qualifier,
        row.qualifier,
        row.description,
      ),
    ];
  });
  // an output's name is its `emit:`; a line kept as code with no `emit:` is unnamed too
  const names = form.outputs.map((row) =>
    row.kind === "qualified"
      ? row.emit
      : (/\bemit:\s*(\w+)/.exec(row.text)?.[1] ?? ""),
  );
  const unnamed = names.filter((n) => n === "").length;
  const outputs = form.outputs.map(
    (row): ReadRow =>
      row.kind !== "qualified"
        ? codeRow(row.text)
        : returnRow(
            row.emit,
            row.qualifier,
            row.emit === "" ? unnamedText(doc, names) : row.description,
            true,
            unnamed,
          ),
  );
  return { description: doc.description, inputs, outputs };
}

function readWorkflow(
  file: ScriptSourceFile,
  def: WorkflowDef,
  doc: ParsedDoc,
): ReadDeclaration {
  const form = workflowForm(file, def);
  return {
    description: doc.description,
    inputs: form.takes.map((t) =>
      paramRow(t.name, t.type, t.description, false),
    ),
    outputs: form.emits.map(
      (row): ReadRow =>
        row.kind === "named"
          ? {
              name: row.name,
              type: row.type,
              tag: { kind: "return", name: row.name },
              text: row.description,
              onSite: false,
            }
          : codeRow(row.text),
    ),
  };
}

function readFunction(
  file: ScriptSourceFile,
  def: FunctionDef,
  doc: ParsedDoc,
): ReadDeclaration {
  const slice = (range: { start: number; end: number } | undefined): string =>
    range ? file.text.slice(range.start, range.end) : "";
  return {
    description: doc.description,
    inputs: def.params.map((p) =>
      paramRow(
        p.name.name,
        slice((p.type ?? p.legacyType)?.range),
        paramText(doc, p.name.name),
        false,
      ),
    ),
    outputs: [
      returnRow(
        "",
        slice((def.returnType ?? def.legacyReturnType)?.range),
        unnamedText(doc, [""]),
        false,
        1,
      ),
    ],
  };
}

/** A declaration's description and rows, as its doc comment has them; `records` are the project's record types. */
export function readDeclaration(
  file: ScriptSourceFile,
  d: Declaration,
  catalogue: ScriptCatalogue,
  records: ReadonlySet<string>,
): ReadDeclaration {
  const doc = parseDocComment(docComment(d)?.text ?? "");
  if (d.kind === "Process")
    return (d as TypedProcess).typed
      ? readTyped(file, d as TypedProcess, catalogue, records, doc)
      : readLegacy(file, d as LegacyProcess, catalogue, doc);
  if (d.kind === "Workflow") return readWorkflow(file, d as WorkflowDef, doc);
  return readFunction(file, d as FunctionDef, doc);
}

/** The names of the project's record types, `Record` included. */
export function recordNames(state: EditState): Set<string> {
  const names = new Set(["Record"]);
  for (const path of state.model.paths()) {
    const source = state.model.file(path)?.source;
    if (source?.language !== "nextflow") continue;
    for (const item of (source as ScriptSourceFile).ast?.body ?? [])
      if (item.kind === "Record") names.add(item.name.name);
  }
  return names;
}

interface Found {
  readonly path: string;
  readonly file: ScriptSourceFile;
  readonly declaration: Declaration;
  readonly kind: DocsKind;
  readonly name: string | null;
  /** The name is declared twice in the file. */
  readonly twice: boolean;
}

function findAll(state: EditState): Found[] {
  return state.model.paths().flatMap((path) => {
    const file = parsedScript(state.model.file(path)?.source);
    if (file === null) return [];
    const all = documented(file);
    return all.map((declaration) => ({
      path,
      file,
      declaration,
      kind: kindOf(declaration) as DocsKind,
      name: nameOf(declaration),
      twice: all.filter((d) => nameOf(d) === nameOf(declaration)).length > 1,
    }));
  });
}

function metaOf(
  state: EditState,
  path: string,
): {
  path: string;
  description: string;
  inputs: boolean;
  outputs: boolean;
} | null {
  const meta = `${path.slice(0, path.lastIndexOf("/") + 1)}meta.yml`;
  const text = state.model.file(meta)?.source.text;
  if (text === undefined) return null;
  const spec = readModuleSpec(text);
  if ("problem" in spec) return null;
  return {
    path: meta,
    description: spec.description ?? "",
    inputs: spec.inputs.length > 0,
    outputs: spec.outputs.length > 0,
  };
}

function declarations(state: EditState): DocsDeclaration[] {
  const records = recordNames(state);
  const registry = registryFoldersOf(state.model);
  const found = findAll(state).sort((a, b) => {
    // the entry workflow first, then by name; files are already in path order
    const x = a.name ?? "";
    const y = b.name ?? "";
    return x < y ? -1 : x > y ? 1 : 0;
  });
  let entry = false;
  return found.map((f): DocsDeclaration => {
    const { path, kind, name } = f;
    const inRegistry = registry.some((r) => path.startsWith(`${r.path}/`));
    const locked = inRegistry
      ? REGISTRY_LOCK
      : f.twice
        ? twiceLock(name)
        : null;
    // only the first entry workflow is on the site
    const shown = name !== null || !entry;
    if (name === null) entry = true;
    const read = readDeclaration(
      f.file,
      f.declaration,
      state.catalogue,
      records,
    );
    const meta = kind === "function" ? null : metaOf(state, path);
    const { range } = f.declaration;
    const comment = docComment(f.declaration)?.range;
    const newline = f.file.text.indexOf("\n", range.start);
    const span: DocsSpan = {
      path,
      range: comment
        ? { start: comment.start, end: comment.end }
        : {
            start: range.start,
            end: newline < 0 || newline > range.end ? range.end : newline,
          },
    };
    const source = comment && f.file.text.slice(comment.start, comment.end);
    const doc = parseDocComment(source ?? "");
    const outputNames = read.outputs.map((o) =>
      o.tag?.kind === "return" ? (o.tag.name ?? "") : "",
    );
    /** The field's own lines of the comment, else the whole of it. */
    const place = (
      part: Extract<DocsTarget, { kind: "declaration" }>["field"],
      text: string,
    ): DocsSpan => {
      const lines =
        part.kind === "description"
          ? doc.descriptionLines
          : part.kind === "param"
            ? doc.params.find((e) => e.name === part.name)
            : part.name !== null
              ? doc.returns.find((e) => e.name === part.name)
              : text !== ""
                ? unnamedReturn(doc, outputNames)
                : null;
      return comment && source && lines
        ? { path, range: linesSpan(source, comment.start, lines) }
        : span;
    };
    const field = (
      part: Extract<DocsTarget, { kind: "declaration" }>["field"],
      text: string,
      onSite: boolean,
    ): DocsField => ({
      target: {
        kind: "declaration",
        path,
        declaration: kind,
        name,
        field: part,
      },
      text,
      place: place(part, text),
      onSite: onSite && shown,
      locked,
    });
    const rows = (list: readonly ReadRow[], replaced: boolean): DocsRow[] =>
      list.map((row) => ({
        name: row.name,
        type: row.type,
        field: row.tag
          ? field(row.tag, row.text, row.onSite && !replaced)
          : null,
      }));
    return {
      kind,
      name,
      place: {
        path,
        line: range.line,
        range: { start: range.start, end: range.end },
      },
      registry: inRegistry,
      duplicate: found.some(
        (o) => o.path !== path && o.kind === kind && o.name === name,
      ),
      meta: meta && { path: meta.path, description: meta.description },
      description: field({ kind: "description" }, read.description, true),
      inputs: rows(read.inputs, meta?.inputs ?? false),
      outputs: rows(read.outputs, meta?.outputs ?? false),
    };
  });
}

const schemaField = (
  target: DocsTarget,
  text: string,
  place: DocsSpan,
  onSite = true,
  locked: string | null = null,
): DocsField => ({ target, text, place, onSite, locked });

/** A member of the schema, key to value. */
const spanOf = (m: {
  readonly keyRange: { readonly start: number };
  readonly valueRange: { readonly end: number };
}): DocsSpan => ({
  path: SCHEMA_PATH,
  range: { start: m.keyRange.start, end: m.valueRange.end },
});

/** `obj`'s `key`, or `fallback` while it isn't there. */
function keySpan(
  obj: JsonObject | null,
  key: string,
  fallback: DocsSpan,
): DocsSpan {
  const found = obj ? member(obj, key) : undefined;
  return found ? spanOf(found) : fallback;
}

/** The root's `key`, or the file's first line when it has none. */
function rootSpan(doc: SchemaDocument, key: string): DocsSpan {
  const found = doc.root ? member(doc.root, key) : undefined;
  if (found) return spanOf(found);
  const newline = doc.text.indexOf("\n");
  return {
    path: SCHEMA_PATH,
    range: { start: 0, end: newline < 0 ? doc.text.length : newline },
  };
}

const textOf = (obj: JsonObject | null, key: string): string =>
  obj ? (stringOf(member(obj, key)?.value) ?? "") : "";

function paramsOf(doc: SchemaDocument, group: string | null): DocsParam[] {
  return doc.params
    .filter((p) => p.group === group)
    .map((p): DocsParam => {
      const obj = p.member.value.kind === "object" ? p.member.value : null;
      const locked = obj
        ? null
        : "This entry isn't an object, so it can only be edited in code.";
      const field = (part: "description" | "helpText", text: string) =>
        schemaField(
          { kind: "param", group, name: p.name, field: part },
          text,
          keySpan(
            obj,
            part === "helpText" ? "help_text" : part,
            spanOf(p.member),
          ),
          true,
          locked,
        );
      const start = p.member.keyRange.start;
      return {
        name: p.name,
        type: textOf(obj, "type"),
        default: p.row.default === null ? null : String(p.row.default),
        pattern: p.row.pattern || null,
        required: p.row.required,
        hidden: p.row.hidden,
        place: {
          path: SCHEMA_PATH,
          line: doc.text.slice(0, start).split("\n").length,
          range: { start, end: p.member.valueRange.end },
        },
        description: field("description", p.row.description),
        helpText: field("helpText", p.row.helpText),
      };
    });
}

function groupsOf(doc: SchemaDocument): DocsGroup[] {
  const other = paramsOf(doc, null);
  const groups = [...doc.groups]
    .sort((a, b) => a.member.keyRange.start - b.member.keyRange.start)
    .filter((g) => g.key !== "manifest")
    .map((g): DocsGroup => {
      const title = textOf(g.object, "title");
      return {
        key: g.key,
        heading: title || g.key,
        title: schemaField(
          { kind: "group", key: g.key, field: "title" },
          title,
          keySpan(g.object, "title", spanOf(g.member)),
        ),
        description: schemaField(
          { kind: "group", key: g.key, field: "description" },
          textOf(g.object, "description"),
          keySpan(g.object, "description", spanOf(g.member)),
          false,
        ),
        params: paramsOf(doc, g.key),
      };
    });
  return other.length === 0
    ? groups
    : [
        {
          key: null,
          heading: "Other",
          title: null,
          description: null,
          params: other,
        },
        ...groups,
      ];
}

export function docsView(state: EditState): DocsView {
  const source = state.model.file(SCHEMA_PATH)?.source;
  const doc = source ? readSchema(source.text) : null;
  const ok = doc?.status === "ok" ? doc : null;
  const title = textOf(ok?.root ?? null, "title");
  const declared = declarations(state);
  const of = (kind: DocsKind) => declared.filter((d) => d.kind === kind);
  return {
    heading:
      title.replace(/ pipeline parameters$/i, "") ||
      manifestName(state) ||
      "Pipeline",
    title:
      ok &&
      schemaField(
        { kind: "schema", field: "title" },
        title,
        rootSpan(ok, "title"),
      ),
    description:
      ok &&
      schemaField(
        { kind: "schema", field: "description" },
        textOf(ok.root, "description"),
        rootSpan(ok, "description"),
      ),
    readme: ["README.md", "readme.md"].find((p) => state.model.file(p)) ?? null,
    schema: doc === null ? "missing" : ok ? "ok" : "unreadable",
    groups: ok ? groupsOf(ok) : [],
    workflows: of("workflow"),
    processes: of("process"),
    functions: of("function"),
  };
}
