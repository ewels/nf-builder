// Member-level text edits on a parsed JSON object (F-602, FI-10): only the bytes of the member that changes are touched,
// so the rest of the user's file (key order, spacing, keys we don't know) stays as written.

import type { TextEdit } from "@nf-builder/lang-core";
import type { JsonMember, JsonObject } from "./json-tree.ts";

const WIDTH = 80;

/**
 * JSON text in nf-schema's style: objects expanded, arrays of scalars on one line when the line fits in 80 columns.
 * `base` is the indentation of the line the value starts on; later lines are indented one `step` deeper per level (a
 * tab file stays tabs).
 */
export function printJson(value: unknown, step: string, base: string): string {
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
  return walk(value, base);
}

/** `text` with the line endings of `source`: CRLF when the file's first line break is one (as `withEndings` of the script edits). */
export const withEndings = (source: string, text: string): string =>
  /\r?\n/.exec(source)?.[0] === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text;

function entryText(key: string, valueText: string): string {
  return `${JSON.stringify(key)}: ${valueText}`;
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

/** Delete the member at `index` with its separator; the only member leaves `{}`. Undoes `insertMember` byte for byte. */
export function removeMember(obj: JsonObject, index: number): TextEdit[] {
  const member = obj.members[index];
  if (member === undefined) return [];
  if (obj.members.length === 1) return [{ ...obj.range, text: "{}" }];
  const next = obj.members[index + 1];
  const previous = obj.members[index - 1] as JsonMember;
  return [
    next
      ? { start: member.keyRange.start, end: next.keyRange.start, text: "" }
      : {
          start: previous.valueRange.end,
          end: member.valueRange.end,
          text: "",
        },
  ];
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
