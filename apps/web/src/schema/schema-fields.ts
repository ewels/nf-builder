// The text of the schema row's fields (F-602, FI-10): what a default or an enum looks like as typed, and what typed text
// means for the row's type. Pure, so the editor only decides when to commit.
import type {
  SchemaParamRow,
  SchemaScalar,
  SchemaType,
} from "@nf-builder/engine";

export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

/** One value as the type reads it; null for text the type can't hold. */
function scalarOf(type: SchemaType, text: string): SchemaScalar | null {
  if (type === "string") return text;
  if (type === "boolean")
    return text === "true" ? true : text === "false" ? false : null;
  if (type === "integer") return /^-?\d+$/.test(text) ? Number(text) : null;
  if (type === "number") {
    const n = Number(text);
    return text.trim() !== "" && Number.isFinite(n) ? n : null;
  }
  return null;
}

const WANTS: Record<SchemaType, string> = {
  string: "text",
  integer: "a whole number",
  number: "a number",
  boolean: "true or false",
  object: "empty: the form doesn't set an object default",
  array: "empty: the form doesn't set an array default",
};

/** The default a typed text means: empty is no default, because nf-schema wants the key omitted. */
export function parseDefault(
  type: SchemaType,
  text: string,
): Parsed<SchemaScalar | null> {
  if (text === "") return { ok: true, value: null };
  const value = scalarOf(type, text.trim() === text ? text : text.trim());
  return value === null
    ? { ok: false, message: `The default must be ${WANTS[type]}.` }
    : { ok: true, value };
}

/** The allowed values a typed text means: one per line, empty lines dropped, none for no list. */
export function parseEnum(
  type: SchemaType,
  text: string,
): Parsed<readonly SchemaScalar[] | null> {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  if (lines.length === 0) return { ok: true, value: null };
  const values: SchemaScalar[] = [];
  for (const line of lines) {
    const value = scalarOf(type, line);
    if (value === null)
      return {
        ok: false,
        message: `"${line}" isn't allowed: each value must be ${WANTS[type]}.`,
      };
    values.push(value);
  }
  return { ok: true, value: values };
}

export const defaultText = (row: SchemaParamRow): string =>
  row.default === null ? "" : String(row.default);

export const enumText = (row: SchemaParamRow): string =>
  row.enum === null ? "" : row.enum.map(String).join("\n");
