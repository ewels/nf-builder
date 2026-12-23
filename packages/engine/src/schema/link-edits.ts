// The `schema` key of a param's entry in nextflow_schema.json (F-721, FI-13): only that member is written, so linking
// never reformats the entry.
import type { TextEdit } from "@nf-builder/lang-core";
import { member, readSchema, type SchemaDocument } from "./document";
import {
  insertMember,
  removeMember,
  textWithin,
  withEndings,
} from "./json-edit";
import type { JsonObject } from "./json-tree";

/** The param's entry object: of repeated names, the one with a `schema` key, else the first. */
function entryOf(doc: SchemaDocument, param: string): JsonObject | null {
  const entries = doc.params
    .filter((p) => p.name === param)
    .map((p) => p.member.value)
    .filter((v): v is JsonObject => v.kind === "object");
  return entries.find((e) => member(e, "schema")) ?? entries[0] ?? null;
}

/** The raw `schema` value of the param's entry: a string's value, else the value's text; null when there is none. */
export function schemaKeyOf(doc: SchemaDocument, param: string): string | null {
  const entry = entryOf(doc, param);
  const node = entry ? member(entry, "schema")?.value : undefined;
  if (node === undefined) return null;
  return node.kind === "scalar" && typeof node.value === "string"
    ? node.value
    : doc.text.slice(node.range.start, node.range.end);
}

/** Sets the `schema` key, after `type`, `format` and `exists`; null when there is no entry or it isn't an object. */
export function setSchemaKey(
  doc: SchemaDocument,
  param: string,
  path: string,
): TextEdit[] | null {
  const entry = entryOf(doc, param);
  if (entry === null) return null;
  const text = JSON.stringify(path);
  const existing = member(entry, "schema");
  if (existing) return [{ ...existing.valueRange, text }];
  const after = entry.members.reduce(
    (at, m, i) =>
      m.key === "type" || m.key === "format" || m.key === "exists" ? i + 1 : at,
    0,
  );
  return insertMember(entry, after, "schema", text).map((e) => ({
    ...e,
    text: withEndings(doc.text, e.text),
  }));
}

/** Removes the `schema` key; null when there is none. */
export function removeSchemaKey(
  doc: SchemaDocument,
  param: string,
): TextEdit[] | null {
  const entry = entryOf(doc, param);
  const index = entry?.members.findIndex((m) => m.key === "schema") ?? -1;
  return entry && index >= 0 ? removeMember(entry, index) : null;
}

/** Runs `steps` in turn, re-reading the document each time. One step: its own edits. Several: one edit trimmed to the changed span. */
export function schemaSteps(
  doc: SchemaDocument,
  steps: readonly ((d: SchemaDocument) => TextEdit[])[],
): TextEdit[] {
  const [first, ...rest] = steps;
  if (first === undefined) return [];
  if (rest.length === 0) return first(doc);
  let text = doc.text;
  for (const step of steps)
    text = textWithin(
      text,
      { start: 0, end: text.length },
      step(readSchema(text)),
    );
  const before = doc.text;
  if (text === before) return [];
  let start = 0;
  while (before[start] === text[start]) start++;
  let tail = 0;
  const limit = Math.min(before.length, text.length) - start;
  while (
    tail < limit &&
    before[before.length - 1 - tail] === text[text.length - 1 - tail]
  )
    tail++;
  return [
    {
      start,
      end: before.length - tail,
      text: text.slice(start, text.length - tail),
    },
  ];
}
