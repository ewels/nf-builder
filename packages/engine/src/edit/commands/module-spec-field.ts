// setModuleSpecField (F-604, FI-20): one form field of a meta.yml. A string field that is already a plain or quoted
// scalar is replaced where it stands, so editing a description changes one line. Anything else (a list, an added or
// removed key, a block scalar) reprints its top-level pair, and nothing outside that pair changes.
import type {
  SetModuleSpecField,
  SpecJson,
  SpecPointer,
  TextEdit,
  TextPatch,
} from "@nf-builder/lang-core";
import {
  Document,
  isMap,
  isScalar,
  parseDocument,
  Scalar,
  YAMLMap,
  type Document as YamlDocument,
} from "yaml";
import { PRINT_OPTIONS, sectionEdits } from "../../module-spec/print";
import type { EditState } from "../apply";
import { diffText } from "../patches";
import { EditRefusal } from "../refusal";

const TEXT = new Set(["name", "description"]);
const LISTS = new Set(["keywords", "authors", "maintainers"]);
const TOOL_FIELDS = new Set([
  "description",
  "homepage",
  "documentation",
  "tool_dev_url",
  "doi",
  "licence",
  "identifier",
]);
const TOOL_LISTS = new Set(["licence"]);
const PARAM_FIELDS = new Set(["type", "description", "pattern"]);
const SECTION_KEYS = new Set(["input", "output", "topics"]);

type Kind = "string" | "strings" | "tools";

/** What a pointer may hold, or null when the form doesn't edit it. */
function kindOf(field: SpecPointer): Kind | null {
  const [head, ...rest] = field;
  if (typeof head !== "string") return null;
  if (rest.length === 0) {
    if (TEXT.has(head)) return "string";
    if (LISTS.has(head)) return "strings";
    return head === "tools" ? "tools" : null;
  }
  const last = field[field.length - 1];
  if (typeof last !== "string") return null;
  if (head === "tools")
    return field.length === 4 &&
      typeof field[1] === "number" &&
      TOOL_FIELDS.has(last)
      ? TOOL_LISTS.has(last)
        ? "strings"
        : "string"
      : null;
  if (SECTION_KEYS.has(head) && PARAM_FIELDS.has(last) && field.length >= 3)
    return "string";
  return null;
}

const isStrings = (v: SpecJson): boolean =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

function validValue(kind: Kind, value: SpecJson): boolean {
  if (kind === "string") return typeof value === "string";
  if (kind === "strings") return isStrings(value);
  return (
    Array.isArray(value) &&
    value.every(
      (t) =>
        typeof t === "object" &&
        t !== null &&
        !Array.isArray(t) &&
        Object.keys(t).length === 1 &&
        typeof Object.values(t)[0] === "object",
    )
  );
}

/** Where a param field lives: an nf-core entry is a single-key map holding the fields, so the path goes through its key. */
function resolve(doc: YamlDocument.Parsed, field: SpecPointer): SpecPointer {
  const head = field[0];
  if (typeof head !== "string" || !SECTION_KEYS.has(head)) return field;
  const parent = doc.getIn(field.slice(0, -1), true);
  if (
    isMap(parent) &&
    parent.items.length === 1 &&
    !(parent.has("name") && isScalar(parent.get("name", true))) &&
    isMap((parent.items[0] as { value: unknown }).value)
  ) {
    const key = (parent.items[0] as { key: { value: unknown } }).key.value;
    return [
      ...field.slice(0, -1),
      String(key),
      field[field.length - 1] as string,
    ];
  }
  return field;
}

export function setModuleSpecField(
  state: EditState,
  command: SetModuleSpecField,
): TextPatch[] {
  const { path, field, value } = command;
  const file = state.model.file(path);
  if (!file)
    throw new EditRefusal("not-found", `There is no file ${path}.`, path);
  const kind = kindOf(field);
  if (kind === null)
    throw new EditRefusal(
      "invalid",
      `The meta.yml form doesn't edit ${field.join(".")}. Use the Code tab.`,
      path,
    );
  if (value !== undefined && !validValue(kind, value))
    throw new EditRefusal(
      "invalid",
      `That isn't a valid value for ${field.join(".")}.`,
      path,
    );
  const text = file.source.text;
  const doc = parseDocument(text);
  if (doc.errors.length > 0 || !isMap(doc.contents))
    throw new EditRefusal(
      "invalid",
      `${path} isn't a YAML map, so the form can't edit it. Fix it in the Code tab first.`,
      path,
    );
  const target = resolve(doc, field);
  const old = doc.getIn(target, true);
  const edit = inPlace(old, value) ?? reprint(text, doc, target, value);
  const result = edit && diffText(text, applyOne(text, edit));
  return result ? [{ kind: "edit", path, edits: [result] }] : [];
}

const applyOne = (text: string, e: TextEdit): string =>
  text.slice(0, e.start) + e.text + text.slice(e.end);

/** A string scalar replaced where it is, keeping its quote style; null when that isn't possible. */
function inPlace(old: unknown, value: SpecJson | undefined): TextEdit | null {
  if (
    !isScalar(old) ||
    typeof value !== "string" ||
    typeof old.value !== "string"
  )
    return null;
  const range = old.range;
  if (!range || value.includes("\n")) return null;
  if (old.type === "BLOCK_LITERAL" || old.type === "BLOCK_FOLDED") return null;
  const node = new Scalar(value);
  if (old.type !== undefined && old.type !== "PLAIN") node.type = old.type;
  const printed = new Document(node).toString(PRINT_OPTIONS).replace(/\n$/, "");
  if (printed.includes("\n")) return null;
  return { start: range[0], end: range[1], text: printed };
}

/** The top-level pair `target` is in, printed from the changed document. */
function reprint(
  text: string,
  doc: YamlDocument.Parsed,
  target: SpecPointer,
  value: SpecJson | undefined,
): TextEdit | null {
  if (value === undefined) doc.deleteIn(target);
  else doc.setIn(target, doc.createNode(value));
  const key = String(target[0]);
  const pair = (doc.contents as YAMLMap).items.find(
    (p) => isScalar(p.key) && p.key.value === key,
  );
  let printed: string | null = null;
  if (pair !== undefined) {
    const one = new YAMLMap();
    one.items.push(pair);
    const out = new Document(one);
    printed = out.toString(PRINT_OPTIONS).replace(/\n$/, "");
  }
  const edits = sectionEdits(text, new Map([[key, printed]]));
  const edit = edits[0];
  return edit ?? null;
}
