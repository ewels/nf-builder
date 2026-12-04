// Member-level text edits on a parsed JSON object (F-602, FI-10): only the bytes of the member that changes are touched,
// so the rest of the user's file (key order, spacing, keys we don't know) stays as written.

import type { TextEdit } from "@nf-builder/lang-core";
import type { JsonMember, JsonObject } from "./json-tree.ts";

export { indentOf } from "./json-tree.ts";

const WIDTH = 80;

/**
 * JSON text in nf-schema's style: objects expanded, arrays of scalars on one line when the line fits in 80 columns.
 * `column` is the indentation of the line the value starts on; later lines are indented one `indent` deeper per level.
 */
export function printJson(
  value: unknown,
  indent: string,
  column: number,
): string {
  const pad = (n: number) => " ".repeat(n);
  const step = indent.startsWith("\t") ? "\t" : indent;
  const walk = (v: unknown, base: string): string => {
    if (Array.isArray(v)) {
      if (v.length === 0) return "[]";
      const scalars = v.every((x) => typeof x !== "object" || x === null);
      if (scalars) {
        const inline = `[${v.map((x) => JSON.stringify(x)).join(", ")}]`;
        if (base.length + inline.length <= WIDTH) return inline;
      }
      const inner = base + step;
      return `[\n${v.map((x) => inner + walk(x, inner)).join(",\n")}\n${base}]`;
    }
    if (typeof v === "object" && v !== null) {
      const entries = Object.entries(v).filter(([, x]) => x !== undefined);
      if (entries.length === 0) return "{}";
      const inner = base + step;
      return `{\n${entries
        .map(([k, x]) => `${inner}${JSON.stringify(k)}: ${walk(x, inner)}`)
        .join(",\n")}\n${base}}`;
    }
    return JSON.stringify(v);
  };
  return walk(value, pad(column));
}

function entryText(key: string, valueText: string): string {
  return `${JSON.stringify(key)}: ${valueText}`;
}

function memberOf(obj: JsonObject, key: string): JsonMember | undefined {
  return obj.members.find((m) => m.key === key);
}

/** Replace a member's value, or append the member when the key is absent. */
export function setMember(
  obj: JsonObject,
  key: string,
  valueText: string,
): TextEdit[] {
  const member = memberOf(obj, key);
  if (member === undefined)
    return insertMember(obj, obj.members.length, key, valueText);
  return [{ ...member.valueRange, text: valueText }];
}

/** Insert a member before `index` (clamped; past the last member appends). */
export function insertMember(
  obj: JsonObject,
  index: number,
  key: string,
  valueText: string,
): TextEdit[] {
  return insertMembers(obj, index, [[key, valueText]]);
}

/** Insert several members, in order, as one edit before `index`. */
export function insertMembers(
  obj: JsonObject,
  index: number,
  entries: readonly (readonly [string, string])[],
): TextEdit[] {
  if (entries.length === 0) return [];
  const n = obj.members.length;
  const at = Math.max(0, Math.min(index, n));
  const texts = entries.map(([k, v]) => entryText(k, v));
  if (n === 0) {
    const inner = obj.lineIndent + obj.unit;
    return [
      {
        ...obj.range,
        text: `{\n${texts.map((t) => inner + t).join(",\n")}\n${obj.lineIndent}}`,
      },
    ];
  }
  const sep = obj.memberIndent === null ? " " : `\n${obj.memberIndent}`;
  if (at === n) {
    const last = obj.members[n - 1] as JsonMember;
    return [
      {
        start: last.valueRange.end,
        end: last.valueRange.end,
        text: texts.map((t) => `,${sep}${t}`).join(""),
      },
    ];
  }
  const next = obj.members[at] as JsonMember;
  return [
    {
      start: next.keyRange.start,
      end: next.keyRange.start,
      text: texts.map((t) => `${t},${sep}`).join(""),
    },
  ];
}

/** Remove a member together with its comma and line. */
export function removeMember(obj: JsonObject, key: string): TextEdit[] {
  const i = obj.members.findIndex((m) => m.key === key);
  if (i < 0) return [];
  const member = obj.members[i] as JsonMember;
  if (obj.members.length === 1) return [{ ...obj.range, text: "{}" }];
  const next = obj.members[i + 1];
  if (next !== undefined)
    return [
      { start: member.keyRange.start, end: next.keyRange.start, text: "" },
    ];
  const prev = obj.members[i - 1] as JsonMember;
  return [{ start: prev.valueRange.end, end: member.valueRange.end, text: "" }];
}

/** Rewrite a member's key, keeping its value. */
export function renameMember(
  obj: JsonObject,
  from: string,
  to: string,
): TextEdit[] {
  const member = memberOf(obj, from);
  if (member === undefined) return [];
  return [{ ...member.keyRange, text: JSON.stringify(to) }];
}

/**
 * Move the member `key` of `from` to position `index` of `to` (an index counted before the removal; moving within one
 * object to where it already is gives no edits). The member's bytes are copied, re-indented for the new object.
 */
export function moveMember(
  from: JsonObject,
  key: string,
  to: JsonObject,
  index: number,
): TextEdit[] {
  const i = from.members.findIndex((m) => m.key === key);
  if (i < 0) return [];
  if (from === to && (index === i || index === i + 1)) return [];
  const member = from.members[i] as JsonMember;
  const raw = from.source.slice(member.valueRange.start, member.valueRange.end);
  const fromIndent = from.memberIndent ?? from.lineIndent + from.unit;
  const toIndent = to.memberIndent ?? to.lineIndent + to.unit;
  const valueText =
    fromIndent === toIndent
      ? raw
      : raw.split(`\n${fromIndent}`).join(`\n${toIndent}`);
  return [
    ...removeMember(from, key),
    ...insertMember(to, index, key, valueText),
  ].sort((a, b) => a.start - b.start);
}

/** The text of `range` of `source` after `edits` (absolute offsets, sorted, inside the range) are applied. */
export function textWithin(
  source: string,
  range: { readonly start: number; readonly end: number },
  edits: readonly TextEdit[],
): string {
  let out = "";
  let at = range.start;
  for (const e of [...edits].sort((a, b) => a.start - b.start)) {
    out += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + source.slice(at, range.end);
}
