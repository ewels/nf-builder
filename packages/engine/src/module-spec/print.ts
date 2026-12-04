// Writing the regenerated sections back into a meta.yml (FI-21). Only the top-level pairs `input`, `output` and `topics`
// are replaced, in place; every other byte stays, comments included. New nodes print the way `nextflow module spec`
// does (SnakeYAML style: sequences not indented, single quotes), and a scalar carried over from the old entry keeps its
// source style, so a `|` description stays a `|` description.
import type { TextEdit } from "@nf-builder/lang-core";
import {
  Document,
  isMap,
  isScalar,
  Pair,
  parseDocument,
  Scalar,
  YAMLMap,
  YAMLSeq,
} from "yaml";
import type { MergedParam } from "./merge";

export const SECTIONS = ["input", "output", "topics"] as const;
export type SectionName = (typeof SECTIONS)[number];

export const PRINT_OPTIONS = {
  indentSeq: false,
  singleQuote: true,
  lineWidth: 0,
} as const;
const TODO_TYPE = "TODO: Add type";
const TODO_DESCRIPTION = "TODO: Add description";

/** The old document's scalar for a field of a paired entry, v1 form or nf-core form. */
function oldScalar(
  oldDoc: Document.Parsed,
  p: MergedParam,
  field: string,
): Scalar | null {
  const old = p.old;
  if (old === null) return null;
  for (const path of [
    [...old.pointer, field],
    ...(old.name === null ? [] : [[...old.pointer, old.name, field]]),
  ]) {
    const node = oldDoc.getIn(path, true);
    if (isScalar(node)) return node;
  }
  return null;
}

function scalar(
  value: string,
  oldDoc: Document.Parsed,
  p: MergedParam,
  field: string,
): Scalar {
  const out = new Scalar(value);
  const was = oldScalar(oldDoc, p, field);
  if (was !== null && was.value === value && was.type !== undefined)
    out.type = was.type;
  return out;
}

const FIELDS = ["name", "type", "description", "pattern"];

/** The old entry's other keys (`ontologies`, `stability`...), in their order: module spec keeps them after the four fields. */
function oldExtras(oldDoc: Document.Parsed, p: MergedParam): Pair[] {
  const old = p.old;
  if (old === null) return [];
  const nested =
    old.name === null ? null : oldDoc.getIn([...old.pointer, old.name], true);
  const node = isMap(nested) ? nested : oldDoc.getIn(old.pointer, true);
  if (!isMap(node)) return [];
  return node.items.flatMap((pair) =>
    isScalar(pair.key) && FIELDS.includes(String(pair.key.value))
      ? []
      : [new Pair(pair.key, pair.value)],
  );
}

function entry(p: MergedParam, oldDoc: Document.Parsed): YAMLMap | YAMLSeq {
  if (p.components !== null) {
    const seq = new YAMLSeq();
    for (const c of p.components) seq.add(entry(c, oldDoc));
    return seq;
  }
  const map = new YAMLMap();
  const add = (key: string, value: string, field = key): void => {
    map.add(new Pair(new Scalar(key), scalar(value, oldDoc, p, field)));
  };
  if (p.name !== null) add("name", p.name);
  add("type", p.type ?? TODO_TYPE);
  add("description", p.description ?? TODO_DESCRIPTION);
  if (p.pattern !== null) add("pattern", p.pattern);
  for (const extra of oldExtras(oldDoc, p)) map.add(extra);
  return map;
}

/** Each section's text (`input:\n- name: ...`, no trailing newline); null for an empty section, which is removed. */
export function printSections(
  merged: Readonly<Record<SectionName, readonly MergedParam[]>>,
  oldDoc: Document.Parsed,
): Map<SectionName, string | null> {
  const out = new Map<SectionName, string | null>();
  for (const name of SECTIONS) {
    const items = merged[name];
    if (items.length === 0) {
      out.set(name, null);
      continue;
    }
    const seq = new YAMLSeq();
    for (const p of items) seq.add(entry(p, oldDoc));
    const root = new YAMLMap();
    root.add(new Pair(new Scalar(name), seq));
    out.set(
      name,
      new Document(root).toString(PRINT_OPTIONS).replace(/\n$/, ""),
    );
  }
  return out;
}

/** Module spec's key order, used to place a section the file doesn't have yet. */
const KEY_ORDER = [
  "$schema",
  "name",
  "version",
  "license",
  "kind",
  "description",
  "keywords",
  "requires",
  "authors",
  "maintainers",
  "tools",
  "input",
  "output",
  "topics",
];

const lineStart = (text: string, offset: number): number =>
  text.lastIndexOf("\n", offset - 1) + 1;
/** The offset after the end of the line holding `offset`. */
const lineEnd = (text: string, offset: number): number => {
  const i = text.indexOf("\n", offset);
  return i < 0 ? text.length : i + 1;
};

/**
 * Edits that put `sections` (top-level keys and their printed pairs) into `text` (valid YAML with a map root): a present section's pair is replaced from its key
 * to the end of its value, a missing one is inserted after the nearest earlier key of module spec's order (else at the
 * end), and an empty one is removed with its lines. Sorted, non-overlapping.
 */
export function sectionEdits(
  text: string,
  sections: ReadonlyMap<string, string | null>,
): TextEdit[] {
  const doc = parseDocument(text);
  const root = doc.contents;
  if (!isMap(root)) return [];
  const pairs = root.items.map((pair) => {
    const keyStart =
      (pair.key as { range?: [number, number, number] }).range?.[0] ?? 0;
    let valueEnd =
      (pair.value as { range?: [number, number, number] } | null)?.range?.[1] ??
      keyStart;
    // a block value's range runs through its last newline: the pair ends at its last character
    while (valueEnd > keyStart && /\s/.test(text[valueEnd - 1] as string))
      valueEnd--;
    return {
      key: isScalar(pair.key) ? String(pair.key.value) : "",
      keyStart,
      valueEnd,
    };
  });
  const edits: TextEdit[] = [];
  for (const [name, printed] of sections) {
    const at = pairs.find((p) => p.key === name);
    if (at !== undefined) {
      if (printed === null) {
        edits.push({
          start: lineStart(text, at.keyStart),
          end: lineEnd(text, Math.max(at.valueEnd - 1, at.keyStart)),
          text: "",
        });
      } else {
        edits.push({ start: at.keyStart, end: at.valueEnd, text: printed });
      }
      continue;
    }
    if (printed === null) continue;
    const order = KEY_ORDER.indexOf(name);
    const before = order < 0 ? KEY_ORDER : KEY_ORDER.slice(0, order);
    const prev = [...pairs]
      .filter((p) => before.includes(p.key))
      .sort((a, b) => KEY_ORDER.indexOf(b.key) - KEY_ORDER.indexOf(a.key))[0];
    let start = prev
      ? lineEnd(text, Math.max(prev.valueEnd - 1, 0))
      : text.length;
    if (prev === undefined && order > 0 && pairs.length > 0)
      start = text.length;
    const prefix =
      start === text.length && !text.endsWith("\n") && text !== "" ? "\n" : "";
    // sections inserted after the same key keep module spec's order: a later one goes after an earlier insert
    const same = edits.filter((e) => e.start === start && e.end === start);
    const insert = `${prefix}${printed}\n`;
    if (same.length > 0) {
      const last = same[same.length - 1] as TextEdit;
      edits.splice(edits.indexOf(last), 1, {
        ...last,
        text: last.text + insert,
      });
      start = last.start;
    } else edits.push({ start, end: start, text: insert });
  }
  return edits.sort((a, b) => a.start - b.start);
}
