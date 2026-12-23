// Writes the builder's form back into the user's `nextflow_schema.json` (F-602, FI-10): entries are matched by `origin`,
// an unchanged entry keeps its bytes, keys the builder doesn't know are never touched, and what is new follows
// nf-schema's order (type, format, pattern, enum, default, description, help_text, hidden). Structural changes (add,
// remove, reorder, move) rebuild only the object that holds the members, from the members' own text.
import type {
  SamplesheetColumn,
  SamplesheetForm,
  SchemaForm,
  SchemaGroupRow,
  SchemaParamRow,
  TextEdit,
} from "@nf-builder/lang-core";
import type { GroupLoc, ParamLoc, SchemaDocument } from "./document";
import { printJson, textWithin, withEndings } from "./json-edit";
import type { JsonMember, JsonNode, JsonObject } from "./json-tree";
import type { SamplesheetDocument } from "./samplesheet-document";

const ENTRY_ORDER = [
  "type",
  "format",
  "pattern",
  "enum",
  "default",
  "description",
  "help_text",
  "hidden",
] as const;
/** An entry that names a samplesheet schema (F-721): `schema` follows `format`. */
type LinkedRow = SchemaParamRow & { readonly schema?: string };
const LINKED_ORDER = [
  "type",
  "format",
  "schema",
  "pattern",
  "enum",
  "default",
  "description",
  "help_text",
  "hidden",
] as const;
/** A samplesheet column's keys: `exists` follows `format`, `errorMessage` follows `description` (F-603). */
const COLUMN_ORDER = [
  "type",
  "format",
  "exists",
  "pattern",
  "enum",
  "default",
  "description",
  "errorMessage",
  "help_text",
  "hidden",
] as const;
const GROUP_ORDER = [
  "title",
  "type",
  "description",
  "required",
  "properties",
] as const;
const ROOT_ORDER = [
  "$schema",
  "$id",
  "title",
  "description",
  "type",
  "$defs",
  "definitions",
  "allOf",
  "properties",
  "required",
] as const;

type EntryKey = (typeof COLUMN_ORDER)[number] | "schema";

function fieldOf(row: SchemaParamRow, key: EntryKey): unknown {
  switch (key) {
    case "schema":
      return (row as LinkedRow).schema;
    case "exists":
      return (row as Partial<SamplesheetColumn>).exists === true
        ? true
        : undefined;
    case "errorMessage":
      return (row as Partial<SamplesheetColumn>).errorMessage || undefined;
    case "type":
      return row.type;
    case "format":
      return row.format || undefined;
    case "pattern":
      return row.pattern || undefined;
    case "enum":
      return row.enum ?? undefined;
    case "default":
      return row.default ?? undefined;
    case "description":
      return row.description || undefined;
    case "help_text":
      return row.helpText || undefined;
    case "hidden":
      return row.hidden || undefined;
  }
}

/** The JSON object of a row, keys in nf-schema's order. */
export function entryObject(
  row: SchemaParamRow,
  order: readonly EntryKey[] = "schema" in row ? LINKED_ORDER : ENTRY_ORDER,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of order) {
    const v = fieldOf(row, key);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

interface Ops {
  readonly set: Map<string, string>;
  readonly remove: Set<string>;
  readonly add: { key: string; text: string }[];
  /** Edits inside members that are neither set nor removed. */
  readonly inner: TextEdit[];
}
const newOps = (): Ops => ({
  set: new Map(),
  remove: new Set(),
  add: [],
  inner: [],
});

const indentOfObject = (obj: JsonObject): string =>
  obj.memberIndent ?? obj.lineIndent + obj.unit;

/** A member's text (key to value end) with its key renamed and edits applied inside its value. */
function memberText(
  source: string,
  m: JsonMember,
  newKey: string,
  edits: readonly TextEdit[],
): string {
  const key = JSON.stringify(newKey);
  return (
    key +
    source.slice(m.keyRange.end, m.valueRange.start) +
    textWithin(source, m.valueRange, edits)
  );
}

function reindent(text: string, from: string, to: string): string {
  return from === to ? text : text.split(`\n${from}`).join(`\n${to}`);
}

/** The object `{ members }` expanded, its members at `inner`, its closing brace at `close`. */
function objectText(members: readonly string[], inner: string, close: string) {
  return members.length === 0
    ? "{}"
    : `{\n${members.map((m) => inner + m).join(",\n")}\n${close}}`;
}

/** Edits that apply `ops` to `obj`: value edits only when no member is added or removed, else one rebuild of the object. */
function planObject(
  obj: JsonObject,
  ops: Ops,
  order: readonly string[],
): TextEdit[] {
  const source = obj.source;
  if (ops.remove.size === 0 && ops.add.length === 0)
    return [
      ...[...ops.set].flatMap(([key, text]) => {
        const m = obj.members.find((x) => x.key === key);
        return m ? [{ ...m.valueRange, text }] : [];
      }),
      ...ops.inner,
    ];
  const texts: { key: string; text: string }[] = [];
  for (const m of obj.members) {
    if (ops.remove.has(m.key)) continue;
    const set = ops.set.get(m.key);
    const inner = ops.inner.filter(
      (e) => e.start >= m.keyRange.start && e.end <= m.valueRange.end,
    );
    texts.push({
      key: m.key,
      text:
        set !== undefined
          ? memberText(source, m, m.key, [{ ...m.valueRange, text: set }])
          : memberText(source, m, m.key, inner),
    });
  }
  for (const add of [...ops.add].sort(
    (a, b) => order.indexOf(a.key) - order.indexOf(b.key),
  )) {
    const rank = order.indexOf(add.key);
    let at = 0;
    texts.forEach((t, i) => {
      const r = order.indexOf(t.key);
      if (r >= 0 && r < rank) at = i + 1;
    });
    texts.splice(at, 0, { key: add.key, text: add.text });
  }
  const inner = indentOfObject(obj);
  return [
    {
      ...obj.range,
      text: objectText(
        texts.map((t) => t.text),
        inner,
        obj.lineIndent,
      ),
    },
  ];
}

/** Edits that turn the entry `loc` into `row` (without renaming it). */
function entryEdits(
  loc: ParamLoc,
  row: SchemaParamRow,
  order: readonly EntryKey[],
): TextEdit[] {
  const obj = loc.member.value;
  if (obj.kind !== "object" || !loc.row.editable) return [];
  const ops = newOps();
  const column = indentOfObject(obj);
  for (const key of order) {
    const a = fieldOf(loc.row, key);
    const b = fieldOf(row, key);
    if (same(a, b)) continue;
    const exists = obj.members.some((m) => m.key === key);
    if (b === undefined) ops.remove.add(key);
    else if (exists) ops.set.set(key, printJson(b, obj.unit, column));
    else
      ops.add.push({
        key,
        text: `"${key}": ${printJson(b, obj.unit, column)}`,
      });
  }
  return planObject(obj, ops, order);
}

/** Writes the members of one `properties` object and its owner's `required` array; shared by both kinds of schema. */
class PropsWriter {
  readonly byOrigin = new Map<string, ParamLoc>();

  constructor(
    readonly source: string,
    readonly unit: string,
    locs: readonly ParamLoc[],
    readonly order: readonly EntryKey[],
  ) {
    for (const p of locs)
      if (!this.byOrigin.has(p.name)) this.byOrigin.set(p.name, p);
  }

  /** `"name": { ... }` for a param that isn't in the file yet, at member indent `indent`. */
  newEntry(row: SchemaParamRow, indent: string): string {
    const order = "schema" in row ? LINKED_ORDER : this.order;
    return `${JSON.stringify(row.name)}: ${printJson(entryObject(row, order), this.unit, indent)}`;
  }

  /** The text of one param member in its new place, and whether anything about it changed. */
  paramMember(row: SchemaParamRow, indent: string): string {
    const loc = row.origin === null ? undefined : this.byOrigin.get(row.origin);
    if (loc === undefined) return this.newEntry(row, indent);
    return reindent(
      memberText(
        this.source,
        loc.member,
        row.name,
        entryEdits(loc, row, this.order),
      ),
      indentOfObject(loc.properties),
      indent,
    );
  }

  /**
   * Plans a `properties` object and its `required` array for `owner`. `rows` are the new rows, `current` the locations
   * the owner holds now.
   */
  container(
    owner: JsonObject,
    current: readonly ParamLoc[],
    rows: readonly SchemaParamRow[],
    ops: Ops,
  ): void {
    const ownerInner = indentOfObject(owner);
    const props = owner.members.find((m) => m.key === "properties");
    const propsObj = props?.value.kind === "object" ? props.value : undefined;
    const inner = propsObj ? indentOfObject(propsObj) : ownerInner + this.unit;
    const sequenceSame =
      rows.length === current.length &&
      rows.every((r, i) => r.origin === current[i]?.name);
    if (propsObj && sequenceSame) {
      rows.forEach((row, i) => {
        const loc = current[i] as ParamLoc;
        if (row.name !== loc.name)
          ops.inner.push({
            ...loc.member.keyRange,
            text: JSON.stringify(row.name),
          });
        ops.inner.push(...entryEdits(loc, row, this.order));
      });
    } else if (rows.length > 0 || propsObj) {
      const text = objectText(
        rows.map((r) => this.paramMember(r, inner)),
        inner,
        ownerInner,
      );
      if (props) ops.set.set("properties", text);
      else ops.add.push({ key: "properties", text: `"properties": ${text}` });
    }
    // the group's required list
    const required = owner.members.find((m) => m.key === "required");
    const cur: string[] = [];
    let plain = true;
    if (required) {
      if (required.value.kind !== "array") plain = false;
      else
        for (const item of required.value.items)
          if (item.kind === "scalar" && typeof item.value === "string")
            cur.push(item.value);
          else plain = false;
    }
    if (!plain) return;
    const here = new Set(current.map((l) => l.name));
    const kept: string[] = [];
    for (const name of cur) {
      if (!here.has(name)) kept.push(name);
      else {
        const row = rows.find((r) => r.origin === name);
        if (row?.required) kept.push(row.name);
      }
    }
    for (const row of rows)
      if (row.required && !kept.includes(row.name)) kept.push(row.name);
    if (same(kept, cur)) return;
    if (kept.length === 0) ops.remove.add("required");
    else {
      const text = printJson(kept, this.unit, ownerInner);
      if (required) ops.set.set("required", text);
      else ops.add.push({ key: "required", text: `"required": ${text}` });
    }
  }
}

class Writer extends PropsWriter {
  readonly root: JsonObject;
  readonly groupByKey = new Map<string, GroupLoc>();

  constructor(
    readonly doc: SchemaDocument,
    readonly next: SchemaForm,
  ) {
    super(doc.text, (doc.root as JsonObject).unit, doc.params, ENTRY_ORDER);
    this.root = doc.root as JsonObject;
    for (const g of doc.groups) this.groupByKey.set(g.key, g);
  }

  groupOps(loc: GroupLoc, group: SchemaGroupRow): Ops {
    const ops = newOps();
    const obj = loc.object;
    const column = indentOfObject(obj);
    for (const [key, value] of [
      ["title", group.title],
      ["description", group.description],
    ] as const) {
      const m = obj.members.find((x) => x.key === key);
      const old = m?.value.kind === "scalar" ? m.value.value : undefined;
      if (value === "" ? old === undefined : old === value) continue;
      if (value === "") ops.remove.add(key);
      else if (m) ops.set.set(key, JSON.stringify(value));
      else
        ops.add.push({
          key,
          text: `"${key}": ${printJson(value, this.unit, column)}`,
        });
    }
    this.container(
      obj,
      this.doc.params.filter((p) => p.group === loc.key),
      group.params,
      ops,
    );
    return ops;
  }

  edits(): TextEdit[] {
    const { root, next, doc } = this;
    const rootInner = indentOfObject(root);
    const ops = newOps();
    const current = doc.groups;
    const structural = !(
      next.groups.length === current.length &&
      next.groups.every((g, i) => g.origin === current[i]?.key)
    );
    const defsMember = root.members.find((m) => m.key === doc.defsKey);
    const defs =
      defsMember?.value.kind === "object" ? defsMember.value : undefined;
    const allOfMember = root.members.find((m) => m.key === "allOf");
    const allOf =
      allOfMember?.value.kind === "array" ? allOfMember.value : undefined;
    const refOf = (key: string) => `#/${doc.defsKey}/${key}`;

    // per-group edits (shared by both paths)
    const groupEditsOf = new Map<SchemaGroupRow, { loc: GroupLoc; ops: Ops }>();
    for (const g of next.groups) {
      const loc = g.origin === null ? undefined : this.groupByKey.get(g.origin);
      if (loc) groupEditsOf.set(g, { loc, ops: this.groupOps(loc, g) });
    }

    if (!structural) {
      const edits: TextEdit[] = [];
      for (const { loc, ops: gops } of groupEditsOf.values())
        edits.push(...planObject(loc.object, gops, GROUP_ORDER));
      for (const [g, { loc }] of groupEditsOf) {
        if (g.key === loc.key) continue;
        edits.push({ ...loc.member.keyRange, text: JSON.stringify(g.key) });
        const item = allOf?.items[loc.allOfIndex];
        const refMember =
          item?.kind === "object"
            ? item.members.find((m) => m.key === "$ref")
            : undefined;
        if (refMember)
          edits.push({
            ...refMember.valueRange,
            text: JSON.stringify(refOf(g.key)),
          });
      }
      ops.inner.push(...edits);
    } else {
      // $defs in the new order, from each group's own text
      const defsInner = defs ? indentOfObject(defs) : rootInner + this.unit;
      const members = next.groups.map((g) => {
        const entry = groupEditsOf.get(g);
        if (!entry)
          return `${JSON.stringify(g.key)}: ${printJson(newGroup(g), this.unit, defsInner)}`;
        return reindent(
          memberText(
            this.source,
            entry.loc.member,
            g.key,
            planObject(entry.loc.object, entry.ops, GROUP_ORDER),
          ),
          defs ? indentOfObject(defs) : defsInner,
          defsInner,
        );
      });
      const defsText = objectText(members, defsInner, rootInner);
      if (defsMember) ops.set.set(doc.defsKey, defsText);
      else
        ops.add.push({
          key: doc.defsKey,
          text: `${JSON.stringify(doc.defsKey)}: ${defsText}`,
        });

      // allOf: the refs in the new order, then the items that aren't refs
      const itemInner = allOf ? this.itemIndent(allOf) : rootInner + this.unit;
      const refText = (key: string) =>
        printJson({ $ref: refOf(key) }, this.unit, itemInner);
      const items: string[] = [];
      for (const g of next.groups) {
        const entry = groupEditsOf.get(g);
        if (!entry) items.push(refText(g.key));
        else if (entry.loc.allOfIndex >= 0) {
          const item = (allOf as { items: readonly JsonNode[] }).items[
            entry.loc.allOfIndex
          ] as JsonNode;
          const refMember =
            item.kind === "object"
              ? item.members.find((m) => m.key === "$ref")
              : undefined;
          items.push(
            g.key === entry.loc.key || !refMember
              ? this.source.slice(item.range.start, item.range.end)
              : textWithin(this.source, item.range, [
                  {
                    ...refMember.valueRange,
                    text: JSON.stringify(refOf(g.key)),
                  },
                ]),
          );
        }
      }
      const refIdx = new Set(
        doc.groups.map((g) => g.allOfIndex).filter((i) => i >= 0),
      );
      allOf?.items.forEach((item, i) => {
        if (!refIdx.has(i))
          items.push(this.source.slice(item.range.start, item.range.end));
      });
      const allOfText =
        items.length === 0
          ? "[]"
          : `[\n${items.map((t) => itemInner + t).join(",\n")}\n${rootInner}]`;
      if (allOfMember) ops.set.set("allOf", allOfText);
      else ops.add.push({ key: "allOf", text: `"allOf": ${allOfText}` });
    }

    // ungrouped params and the top-level required list
    this.container(
      root,
      doc.params.filter((p) => p.group === null),
      next.ungrouped,
      ops,
    );
    return planObject(root, ops, ROOT_ORDER).sort((a, b) => a.start - b.start);
  }

  private itemIndent(allOf: {
    items: readonly JsonNode[];
    range: { start: number };
  }): string {
    const first = allOf.items[0];
    const at = first ? first.range.start : allOf.range.start;
    const start = this.source.lastIndexOf("\n", at - 1) + 1;
    const line = /^[ \t]*/.exec(this.source.slice(start, at))?.[0] ?? "";
    return first ? line : line + this.unit;
  }
}

/** The edits that turn the document into `next`; empty when nothing changed. */
export function schemaEdits(doc: SchemaDocument, next: SchemaForm): TextEdit[] {
  if (doc.status !== "ok" || doc.root === null) return [];
  return new Writer(doc, next)
    .edits()
    .map((e) => ({ ...e, text: withEndings(doc.text, e.text) }));
}

/** The edits that turn a samplesheet schema's columns into `next`; empty when nothing changed (F-603). */
export function samplesheetEdits(
  doc: SamplesheetDocument,
  next: SamplesheetForm,
): TextEdit[] {
  const { root, items, properties } = doc;
  if (doc.status !== "ok" || root === null || items === null) return [];
  const locs: ParamLoc[] = doc.columns.map((c) => ({
    name: c.name,
    group: null,
    properties: properties as JsonObject,
    member: c.member,
    row: c.column,
  }));
  const ops = newOps();
  new PropsWriter(doc.text, root.unit, locs, COLUMN_ORDER).container(
    items,
    locs,
    next.columns,
    ops,
  );
  return planObject(items, ops, GROUP_ORDER)
    .sort((a, b) => a.start - b.start)
    .map((e) => ({ ...e, text: withEndings(doc.text, e.text) }));
}

/** A new samplesheet schema with `columns` (F-721, FI-13). */
export function newSamplesheetText(
  columns: readonly SamplesheetColumn[],
): string {
  const required = columns.filter((c) => c.required).map((c) => c.name);
  const value = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Samplesheet schema",
    type: "array",
    items: {
      type: "object",
      required: required.length > 0 ? required : undefined,
      properties: Object.fromEntries(
        columns.map((c) => [c.name, entryObject(c, COLUMN_ORDER)]),
      ),
    },
  };
  return `${printJson(value, "  ", "")}\n`;
}

/** A new `nextflow_schema.json` for `form` (2020-12, one `$defs` group each, listed in `allOf`). */
export function newSchemaText(form: SchemaForm): string {
  const { groups, ungrouped } = form;
  const value: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Pipeline parameters",
    type: "object",
    $defs: Object.fromEntries(groups.map((g) => [g.key, newGroup(g)])),
    allOf: groups.map((g) => ({ $ref: `#/$defs/${g.key}` })),
  };
  if (ungrouped.length > 0) {
    value.properties = Object.fromEntries(
      ungrouped.map((p) => [p.name, entryObject(p)]),
    );
    const required = ungrouped.filter((p) => p.required).map((p) => p.name);
    if (required.length > 0) value.required = required;
  }
  return `${printJson(value, "  ", "")}\n`;
}

function newGroup(group: SchemaGroupRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (group.title !== "") out.title = group.title;
  out.type = "object";
  if (group.description !== "") out.description = group.description;
  const required = group.params.filter((p) => p.required).map((p) => p.name);
  if (required.length > 0) out.required = required;
  out.properties = Object.fromEntries(
    group.params.map((p) => [p.name, entryObject(p)]),
  );
  return out;
}
