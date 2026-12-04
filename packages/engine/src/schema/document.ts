// Reads `nextflow_schema.json` into the builder's form (F-602, FI-10): groups are the `$defs` (or draft-07
// `definitions`) objects in `allOf` order, ungrouped params are the top-level `properties`. The tree and the locations
// stay on the document so the writer can splice the user's text.
import type {
  SchemaForm,
  SchemaFormat,
  SchemaGroupRow,
  SchemaParamRow,
  SchemaScalar,
  SchemaType,
} from "@nf-builder/lang-core";
import {
  type JsonMember,
  type JsonNode,
  type JsonObject,
  jsonValueOf,
  parseJsonTree,
} from "./json-tree";

const TYPES: readonly string[] = [
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
];
const FORMATS: readonly string[] = [
  "file-path",
  "directory-path",
  "path",
  "file-path-pattern",
];
/** Keys that make an entry something the form can't rewrite. */
const COMPOSED = ["$ref", "anyOf", "oneOf", "allOf", "not", "if"];

/** Where a param entry sits in the text. */
export interface ParamLoc {
  readonly name: string;
  /** The group's key; null for a top-level property. */
  readonly group: string | null;
  /** The `properties` object that holds it. */
  readonly properties: JsonObject;
  readonly member: JsonMember;
  readonly row: SchemaParamRow;
}

/** Where a group sits in the text. */
export interface GroupLoc {
  readonly key: string;
  /** The member in `$defs`. */
  readonly member: JsonMember;
  readonly object: JsonObject;
  /** The `allOf` item that refers to it (index into `allOf`), or -1. */
  readonly allOfIndex: number;
  readonly properties: JsonMember | null;
}

export interface SchemaDocument {
  readonly status: "ok" | "invalid-json" | "not-object";
  readonly text: string;
  readonly parseError: {
    readonly message: string;
    readonly offset: number;
  } | null;
  readonly root: JsonObject | null;
  readonly defsKey: "$defs" | "definitions";
  readonly draft: "2020-12" | "draft-07" | "other" | null;
  /** The group keys `allOf` refers to, in order. */
  readonly allOfRefs: readonly string[];
  readonly form: SchemaForm | null;
  readonly groups: readonly GroupLoc[];
  readonly params: readonly ParamLoc[];
}

export const asObject = (node: JsonNode | undefined): JsonObject | null =>
  node?.kind === "object" ? node : null;
export const member = (obj: JsonObject, key: string): JsonMember | undefined =>
  obj.members.find((m) => m.key === key);
export const stringOf = (node: JsonNode | undefined): string | undefined =>
  node?.kind === "scalar" && typeof node.value === "string"
    ? node.value
    : undefined;

export function requiredOf(obj: JsonObject): Set<string> {
  const node = member(obj, "required")?.value;
  const out = new Set<string>();
  if (node?.kind === "array")
    for (const item of node.items) {
      const s = stringOf(item);
      if (s !== undefined) out.add(s);
    }
  return out;
}

function scalarOf(node: JsonNode | undefined): SchemaScalar | undefined {
  if (node?.kind !== "scalar" || node.value === null) return undefined;
  return node.value;
}

/** One entry as a form row. */
export function rowOfEntry(
  name: string,
  node: JsonNode,
  required: boolean,
): SchemaParamRow {
  const base: SchemaParamRow = {
    origin: name,
    name,
    type: "string",
    default: null,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: "",
    required,
    hidden: false,
    editable: true,
  };
  const obj = asObject(node);
  if (obj === null) return { ...base, editable: false };
  let editable = !COMPOSED.some((k) => member(obj, k) !== undefined);
  const get = (key: string): JsonNode | undefined => member(obj, key)?.value;
  const text = (key: string): string => {
    const node = get(key);
    if (node === undefined) return "";
    const s = stringOf(node);
    if (s === undefined) editable = false;
    return s ?? "";
  };
  let type: SchemaType = "string";
  const typeText = stringOf(get("type"));
  if (typeText !== undefined && TYPES.includes(typeText))
    type = typeText as SchemaType;
  else editable = false;
  let dflt: SchemaScalar | null = null;
  if (get("default") !== undefined) {
    const d = scalarOf(get("default"));
    if (d === undefined) editable = false;
    else dflt = d;
  }
  let enumValues: SchemaScalar[] | null = null;
  const enumNode = get("enum");
  if (enumNode !== undefined) {
    if (enumNode.kind === "array") {
      const values = enumNode.items.map(scalarOf);
      if (values.every((v) => v !== undefined))
        enumValues = values as SchemaScalar[];
      else editable = false;
    } else editable = false;
  }
  let format: SchemaFormat = "";
  const formatText = text("format");
  if (formatText !== "") {
    if (FORMATS.includes(formatText)) format = formatText as SchemaFormat;
    else editable = false;
  }
  let hidden = false;
  const hiddenNode = get("hidden");
  if (hiddenNode !== undefined) {
    if (hiddenNode.kind === "scalar" && typeof hiddenNode.value === "boolean")
      hidden = hiddenNode.value;
    else editable = false;
  }
  return {
    origin: name,
    name,
    type,
    default: dflt,
    description: text("description"),
    helpText: text("help_text"),
    enum: enumValues,
    pattern: text("pattern"),
    format,
    required,
    hidden,
    editable,
  };
}

const refKey = (node: JsonNode, defsKey: string): string | null => {
  const obj = asObject(node);
  const ref = stringOf(obj ? member(obj, "$ref")?.value : undefined);
  const prefix = `#/${defsKey}/`;
  return ref?.startsWith(prefix) ? ref.slice(prefix.length) : null;
};

/** The draft a root object's `$schema` names; null when it has none. */
export function draftOf(root: JsonObject): SchemaDocument["draft"] {
  const text = stringOf(member(root, "$schema")?.value);
  return text === undefined
    ? null
    : text.includes("2020-12")
      ? "2020-12"
      : text.includes("draft-07")
        ? "draft-07"
        : "other";
}

export function readSchema(text: string): SchemaDocument {
  const empty = {
    text,
    root: null,
    defsKey: "$defs" as const,
    draft: null,
    allOfRefs: [],
    form: null,
    groups: [],
    params: [],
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
  const defsKey: "$defs" | "definitions" =
    member(root, "$defs") === undefined &&
    member(root, "definitions") !== undefined
      ? "definitions"
      : "$defs";
  const draft = draftOf(root);

  const allOf = member(root, "allOf")?.value;
  const allOfRefs: string[] = [];
  const refIndex = new Map<string, number>();
  if (allOf?.kind === "array")
    allOf.items.forEach((item, i) => {
      const key = refKey(item, defsKey);
      if (key !== null) {
        allOfRefs.push(key);
        refIndex.set(key, i);
      }
    });
  const defs = asObject(member(root, defsKey)?.value);
  const defMembers = new Map<string, JsonMember>();
  for (const m of defs?.members ?? []) defMembers.set(m.key, m);
  const order = [
    ...allOfRefs.filter(
      (k, i) => defMembers.has(k) && allOfRefs.indexOf(k) === i,
    ),
    ...[...defMembers.keys()].filter((k) => !allOfRefs.includes(k)),
  ];

  const params: ParamLoc[] = [];
  const groupLocs: GroupLoc[] = [];
  const groups: SchemaGroupRow[] = [];
  for (const key of order) {
    const m = defMembers.get(key) as JsonMember;
    const obj = asObject(m.value);
    if (obj === null) continue;
    const required = requiredOf(obj);
    const props = member(obj, "properties");
    const propsObj = asObject(props?.value);
    const rows: SchemaParamRow[] = [];
    for (const pm of propsObj?.members ?? []) {
      const row = rowOfEntry(pm.key, pm.value, required.has(pm.key));
      rows.push(row);
      params.push({
        name: pm.key,
        group: key,
        properties: propsObj as JsonObject,
        member: pm,
        row,
      });
    }
    groupLocs.push({
      key,
      member: m,
      object: obj,
      allOfIndex: refIndex.get(key) ?? -1,
      properties: props ?? null,
    });
    groups.push({
      origin: key,
      key,
      title: stringOf(member(obj, "title")?.value) ?? "",
      description: stringOf(member(obj, "description")?.value) ?? "",
      params: rows,
    });
  }
  const topProps = asObject(member(root, "properties")?.value);
  const topRequired = requiredOf(root);
  const ungrouped: SchemaParamRow[] = [];
  for (const pm of topProps?.members ?? []) {
    const row = rowOfEntry(pm.key, pm.value, topRequired.has(pm.key));
    ungrouped.push(row);
    params.push({
      name: pm.key,
      group: null,
      properties: topProps as JsonObject,
      member: pm,
      row,
    });
  }
  return {
    status: "ok",
    text,
    parseError: null,
    root,
    defsKey,
    draft,
    allOfRefs,
    form: { groups, ungrouped },
    groups: groupLocs,
    params,
  };
}

/** The form of a document; empty for one that isn't a JSON object. */
export function formOf(doc: SchemaDocument): SchemaForm {
  return doc.form ?? { groups: [], ungrouped: [] };
}

/** The plain value of an entry, for checks that look at what the file says. */
export function entryValue(loc: ParamLoc): Record<string, unknown> | null {
  const v = jsonValueOf(loc.member.value);
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}
