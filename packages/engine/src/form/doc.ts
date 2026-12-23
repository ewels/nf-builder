// What the doc comment says after a form edit (F-311, F-316, ADR 0072, LA-50 to LA-52): `@param` for inputs and takes,
// `@return` for outputs and emits. Tags follow renames and removals in place; a described row writes its tag.
import {
  type Comment,
  type DeclarationForm,
  type DocContent,
  editDocText,
  hasUnplacedText,
  normaliseDocText,
  parseDocComment,
  printDocComment,
  removeDocEntry,
  renameDocEntry,
  unnamedReturn,
} from "@nf-builder/lang-core";
import { UNPLACED_LOCK } from "../docs-view/view";
import { EditRefusal } from "../edit/refusal";
import { legacyInputName } from "./read-legacy";

interface DocRow {
  readonly origin: number | null;
  /** Empty for a sole unnamed output. */
  readonly name: string;
  readonly description: string;
}

/** The rows of a form that have tags: `params` (inputs, takes) and `returns` (outputs, emits). */
interface DocRows {
  readonly description: string;
  readonly docKept: readonly string[];
  readonly params: readonly DocRow[];
  readonly returns: readonly DocRow[];
}

function docRows(form: DeclarationForm): DocRows {
  if (form.kind === "workflow")
    return {
      description: form.description,
      docKept: form.docKept,
      params: form.takes,
      returns: form.emits.flatMap((row) => (row.kind === "named" ? [row] : [])),
    };
  if (form.kind === "legacyProcess")
    return {
      description: form.description,
      docKept: form.docKept,
      // a line that declares one identifier is described by its tag; the emit names an output (LA-21)
      params: form.inputs.flatMap((row) =>
        row.kind === "qualified" && legacyInputName(row) !== ""
          ? [
              {
                origin: row.origin,
                name: legacyInputName(row),
                description: row.description,
              },
            ]
          : [],
      ),
      returns: form.outputs.flatMap((row) =>
        row.kind === "qualified"
          ? [
              {
                origin: row.origin,
                name: row.emit,
                description: row.description,
              },
            ]
          : [],
      ),
    };
  // the blocks and statements have no doc comment (F-305)
  if (form.kind !== "typedProcess")
    return { description: "", docKept: [], params: [], returns: [] };
  return {
    description: form.description,
    docKept: form.docKept,
    // a record's fields are tagged like inputs; a field's origin is its row's and its own, kept apart from input origins
    params: form.inputs.flatMap((row): DocRow[] =>
      row.kind === "named"
        ? [row]
        : row.kind === "record"
          ? row.fields.map((f) => ({
              origin:
                row.origin === null || f.origin == null
                  ? null
                  : -1 - (row.origin * 1000 + f.origin),
              name: f.name,
              description: f.description ?? "",
            }))
          : [],
    ),
    returns: form.outputs,
  };
}

/** A kept tag that names a row: `@param x text` or `@return x text`. */
const keptTag = (
  line: string,
): { kind: "param" | "return"; name: string; text: string } | null => {
  const m = /^@(param|returns?)\s+(\w+)\s*([\s\S]*)$/.exec(line);
  return m
    ? {
        kind: m[1] === "param" ? "param" : "return",
        name: m[2] as string,
        text: (m[3] ?? "").replace(/\s*\n\s*/g, " ").trim(),
      }
    : null;
};

/**
 * What the form says the doc comment holds (ADR 0072): the text, a tag per described row, and the tags it keeps. A kept
 * tag that names a row now (an orphan the row was renamed onto) is dropped, and its text is the row's when the row has
 * none, so no name has two tags.
 */
export function docOf(form: DeclarationForm): DocContent {
  const rows = docRows(form);
  const kept = rows.docKept.map((line) => ({ line, tag: keptTag(line) }));
  const own = (kind: "param" | "return", name: string, text: string): string =>
    text !== ""
      ? text
      : (kept.find((k) => k.tag?.kind === kind && k.tag.name === name)?.tag
          ?.text ?? "");
  const params = rows.params.map((row) => ({
    name: row.name,
    text: own("param", row.name, row.description),
  }));
  const returns = rows.returns.map((row) => ({
    name: row.name === "" ? null : row.name,
    text:
      row.name === ""
        ? row.description
        : own("return", row.name, row.description),
  }));
  const taken = (kind: "param" | "return", name: string): boolean =>
    kind === "param"
      ? params.some((p) => p.name === name)
      : returns.some((r) => r.name === name);
  return {
    description: rows.description,
    params,
    returns,
    kept: kept
      .filter((k) => !(k.tag && taken(k.tag.kind, k.tag.name)))
      .map((k) => k.line),
  };
}

/** Whether the form changes what the comment says: its text, a row's description, or the kept tags. A rename or removal alone doesn't: the tag follows it in place. */
function docEdited(original: DocRows, form: DocRows): boolean {
  if (
    form.description !== original.description ||
    JSON.stringify(form.docKept) !== JSON.stringify(original.docKept)
  )
    return true;
  const changed = (
    rows: readonly DocRow[],
    before: readonly DocRow[],
  ): boolean =>
    rows.some((row) => {
      const was = before.find((r) => r.origin === row.origin);
      return row.description !== (was?.description ?? "");
    });
  return (
    changed(form.params, original.params) ||
    changed(form.returns, original.returns)
  );
}

/**
 * The comment with each renamed row's tag renamed, and each removed one's tag removed, in place and in either style
 * (LA-52). Null when nothing is left to say. Undefined when the tags can't follow in place: the renames overlap (a
 * swap, or a new name any tag already has) or an unnamed output got a name; the caller then writes the whole comment.
 */
function followRenames(
  text: string,
  original: DocRows,
  form: DocRows,
): string | null | undefined {
  type Tag = {
    kind: "param" | "return";
    from: string | null;
    to: string | null;
  };
  const doc = parseDocComment(text);
  const unnamed = unnamedReturn(
    doc,
    original.returns.map((r) => r.name),
  );
  const tags: Tag[] = [];
  for (const row of original.params) {
    const now = form.params.find((r) => r.origin === row.origin);
    tags.push({ kind: "param", from: row.name, to: now ? now.name : null });
  }
  for (const row of original.returns) {
    const now = form.returns.find((r) => r.origin === row.origin);
    if (row.name === "") {
      if (!unnamed) continue;
      if (now && now.name !== "") return undefined;
      if (!now) tags.push({ kind: "return", from: unnamed.name, to: null });
      continue;
    }
    tags.push({ kind: "return", from: row.name, to: now ? now.name : null });
  }
  const moving = tags.filter((t) => t.to !== t.from);
  for (const kind of ["param", "return"] as const) {
    const existing = new Set(
      (kind === "param" ? doc.params : doc.returns).map((e) => e.name),
    );
    const targets = moving
      .filter((t) => t.kind === kind && t.to !== null && t.to !== "")
      .map((t) => t.to as string);
    if (
      new Set(targets).size !== targets.length ||
      targets.some((to) => existing.has(to))
    )
      return undefined;
  }
  let result: string | null = text;
  for (const t of moving) {
    if (result === null) break;
    result =
      t.to === null || t.to === ""
        ? removeDocEntry(result, t.kind, t.from)
        : t.from === null
          ? result
          : renameDocEntry(result, t.kind, t.from, t.to);
  }
  return result;
}

/**
 * A comment with text that can't be written again, with each changed description put where it is written. Undefined when
 * that can't be done.
 */
function editInPlace(
  text: string,
  original: DocRows,
  form: DocRows,
): string | null | undefined {
  if (JSON.stringify(form.docKept) !== JSON.stringify(original.docKept))
    return undefined;
  let result = followRenames(text, original, form);
  const names = form.returns.map((r) => r.name);
  const set = (
    field: Parameters<typeof editDocText>[1],
    value: string,
  ): void => {
    if (typeof result !== "string") result = undefined;
    else
      result = editDocText(
        result,
        field,
        normaliseDocText(
          value,
          field.kind === "description" ? "description" : "tag",
        ),
        names,
      );
  };
  if (form.description !== original.description)
    set({ kind: "description" }, form.description);
  for (const kind of ["param", "return"] as const) {
    const rows = kind === "param" ? form.params : form.returns;
    const before = kind === "param" ? original.params : original.returns;
    for (const row of rows) {
      const was = before.find((r) => r.origin === row.origin)?.description;
      if (row.description === (was ?? "")) continue;
      set(
        kind === "param"
          ? { kind, name: row.name }
          : { kind, name: row.name || null },
        row.description,
      );
    }
  }
  return result;
}

/** The text of the doc comment after the edit, null for none (ADR 0072). */
export function nextDoc(
  doc: Comment | null,
  original: DeclarationForm,
  form: DeclarationForm,
  path: string,
): string | null {
  const before = docRows(original);
  const after = docRows(form);
  const edited = docEdited(before, after);
  if (!edited && doc !== null) {
    const followed = followRenames(doc.text, before, after);
    if (followed !== undefined) return followed;
  }
  if (doc !== null && hasUnplacedText(parseDocComment(doc.text))) {
    const placed = edited ? editInPlace(doc.text, before, after) : undefined;
    if (placed === undefined)
      throw new EditRefusal("invalid", UNPLACED_LOCK, path);
    return placed;
  }
  return !edited && doc === null ? null : printDocComment(docOf(form));
}
