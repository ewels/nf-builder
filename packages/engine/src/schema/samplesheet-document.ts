// Reads a samplesheet schema into the builder's rows (F-603, FI-13): an nf-schema samplesheet schema is `type: array`
// with an `items` object whose `properties` are the columns and whose `required` lists the columns a row must fill.
// The tree and the locations stay on the document so the writer can splice the user's text.
import type { SamplesheetColumn, SamplesheetForm } from "@nf-builder/lang-core";
import {
  asObject,
  draftOf,
  member,
  requiredOf,
  rowOfEntry,
  type SchemaDocument,
  stringOf,
} from "./document";
import { type JsonMember, type JsonObject, parseJsonTree } from "./json-tree";

/** Where a column sits in the text. */
export interface ColumnLoc {
  readonly name: string;
  readonly member: JsonMember;
  readonly column: SamplesheetColumn;
}

export interface SamplesheetDocument {
  readonly status: "ok" | "invalid-json" | "not-object" | "not-array";
  readonly text: string;
  readonly parseError: {
    readonly message: string;
    readonly offset: number;
  } | null;
  readonly root: JsonObject | null;
  readonly items: JsonObject | null;
  /** `items.properties`; null when there is none. */
  readonly properties: JsonObject | null;
  /** The `required` member of `items`, when it has one. */
  readonly required: JsonMember | null;
  readonly columns: readonly ColumnLoc[];
  readonly form: SamplesheetForm | null;
  /** Column name to its nf-schema `meta` names (read-only, F-715). */
  readonly meta: Record<string, string[]>;
  readonly draft: SchemaDocument["draft"];
}

/** One column entry as a form row; `exists` and `errorMessage` make it uneditable when they aren't a boolean and a string. */
function columnOf(
  name: string,
  node: JsonMember["value"],
  required: boolean,
): SamplesheetColumn {
  const base = rowOfEntry(name, node, required);
  const obj = asObject(node);
  if (obj === null) return { ...base, exists: false, errorMessage: "" };
  let editable = base.editable;
  const existsNode = member(obj, "exists")?.value;
  let exists = false;
  if (existsNode !== undefined) {
    if (existsNode.kind === "scalar" && typeof existsNode.value === "boolean")
      exists = existsNode.value;
    else editable = false;
  }
  const messageNode = member(obj, "errorMessage")?.value;
  let errorMessage = "";
  if (messageNode !== undefined) {
    const s = stringOf(messageNode);
    if (s === undefined) editable = false;
    else errorMessage = s;
  }
  return { ...base, editable, exists, errorMessage };
}

/** A column's `meta`: a string or a list of strings; anything else reads as none. */
export function columnMeta(node: JsonMember["value"]): string[] {
  const obj = asObject(node);
  const value = obj === null ? undefined : member(obj, "meta")?.value;
  if (value === undefined) return [];
  if (value.kind === "scalar")
    return typeof value.value === "string" ? [value.value] : [];
  if (value.kind !== "array") return [];
  const names: string[] = [];
  for (const item of value.items) {
    if (item.kind !== "scalar" || typeof item.value !== "string") return [];
    names.push(item.value);
  }
  return names;
}

export function readSamplesheetSchema(text: string): SamplesheetDocument {
  const empty = {
    text,
    root: null,
    items: null,
    properties: null,
    required: null,
    columns: [],
    form: null,
    meta: {},
    draft: null,
  };
  const parsed = parseJsonTree(text);
  if (!parsed.ok)
    return {
      ...empty,
      status: "invalid-json",
      parseError: { message: parsed.message, offset: parsed.offset },
    };
  if (parsed.root.kind !== "object")
    return { ...empty, status: "not-object", parseError: null };
  const root = parsed.root;
  const draft = draftOf(root);
  const items = asObject(member(root, "items")?.value);
  if (stringOf(member(root, "type")?.value) !== "array" || items === null)
    return {
      ...empty,
      root,
      draft,
      status: "not-array",
      parseError: null,
    };
  const properties = asObject(member(items, "properties")?.value);
  const required = requiredOf(items);
  const columns: ColumnLoc[] = (properties?.members ?? []).map((m) => ({
    name: m.key,
    member: m,
    column: columnOf(m.key, m.value, required.has(m.key)),
  }));
  return {
    status: "ok",
    text,
    parseError: null,
    root,
    items,
    properties,
    required: member(items, "required") ?? null,
    columns,
    form: { columns: columns.map((c) => c.column) },
    meta: Object.fromEntries(
      columns.map((c) => [c.name, columnMeta(c.member.value)]),
    ),
    draft,
  };
}
