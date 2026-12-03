// Reading a record, a function and an include into their Configure forms (F-323, UX-41): fields, parameters with the
// return type and body, and the entries of an include with their aliases.
import type {
  FunctionDef,
  FunctionForm,
  FunctionParamRow,
  Include,
  IncludeForm,
  IncludeTarget,
  RecordDef,
  RecordForm,
  ScriptSourceFile,
} from "@nf-builder/lang-core";

const slice = (
  file: ScriptSourceFile,
  node: { range: { start: number; end: number } },
): string => file.text.slice(node.range.start, node.range.end);

export function recordForm(file: ScriptSourceFile, d: RecordDef): RecordForm {
  return {
    kind: "record",
    name: d.name.name,
    fields: d.fields.map((f, origin) => ({
      origin,
      name: f.name.name,
      type: f.type ? slice(file, f.type) : "",
    })),
  };
}

/** The text between a block's braces, without its first and last line break, dedented by the least indent of its lines. */
export function blockText(file: ScriptSourceFile, block: FunctionDef["body"]) {
  const inner = file.text
    .slice(block.range.start + 1, block.range.end - 1)
    .replace(/\r\n/g, "\n")
    .replace(/^[ \t]*\n/, "")
    .replace(/\s+$/, "");
  const lines = inner.split("\n");
  const indent = Math.min(
    ...lines
      .filter((l) => l.trim() !== "")
      .map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0),
  );
  if (!Number.isFinite(indent) || indent === 0) return inner;
  return lines.map((l) => l.slice(Math.min(indent, l.length))).join("\n");
}

export function functionForm(
  file: ScriptSourceFile,
  d: FunctionDef,
): FunctionForm {
  const params = d.params.map((p, origin): FunctionParamRow => {
    if (p.def || p.legacyType !== null || p.defaultValue !== null)
      return { origin, kind: "code", text: slice(file, p) };
    return {
      origin,
      kind: "named",
      name: p.name.name,
      type: p.type ? slice(file, p.type) : "",
    };
  });
  return {
    kind: "function",
    name: d.name.name,
    params,
    returnType: d.returnType
      ? slice(file, d.returnType)
      : d.legacyReturnType
        ? slice(file, d.legacyReturnType)
        : "",
    legacyReturn: d.legacyReturnType !== null,
    body: blockText(file, d.body),
  };
}

/** A registry module reference or a `plugin/` source can't be changed in the form; local paths can. */
export const isReadOnlySource = (target: IncludeTarget): boolean =>
  target.kind === "plugin" ||
  ((target.kind === "file" || target.kind === "missing") &&
    target.module !== null);

export const includeForm = (d: Include, target: IncludeTarget): IncludeForm =>
  includeFormOf(d, isReadOnlySource(target), target.kind === "plugin");

/** The Code tab's approximation of `isReadOnlySource`: it has no project to resolve a source in, so it goes by the text. */
export const readOnlyText = (source: string): boolean =>
  source.startsWith("plugin/") || !/^(\.{1,2}\/|\/)/.test(source);

export function includeFormOf(
  d: Include,
  sourceReadOnly: boolean,
  entriesReadOnly: boolean,
): IncludeForm {
  return {
    kind: "include",
    source: d.source.value,
    sourceReadOnly,
    entriesReadOnly,
    entries: d.entries.map((e, origin) => ({
      origin,
      name: e.name.name,
      alias: e.alias?.name ?? "",
    })),
  };
}
