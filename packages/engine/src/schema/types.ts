// Nextflow param types against schema types (F-602, FI-11). The table is verified against 26.10.7: Integer and Float
// accept the numeric schema types as noted, Path wants a path format, and channels, records and tuples are not compared.
import type {
  Expression,
  SchemaFormat,
  SchemaParamRow,
  SchemaScalar,
  SchemaType,
} from "@nf-builder/lang-core";

const PATH_FORMATS: readonly SchemaFormat[] = [
  "file-path",
  "directory-path",
  "path",
];
const STRING_TYPES = new Set([
  "String",
  "Duration",
  "MemoryUnit",
  "VersionNumber",
]);
const SCALARS = new Set([
  "Boolean",
  "Integer",
  "Float",
  "Number",
  "String",
  "Path",
  "Duration",
  "MemoryUnit",
  "VersionNumber",
]);

/** `Value<V>` unwrapped and the `?` dropped; the base name and its generic arguments. */
function parts(nfType: string): { base: string; args: string[] } {
  let t = nfType.trim().replace(/\?$/, "");
  const value = /^Value<(.*)>$/.exec(t);
  if (value?.[1] !== undefined) t = value[1].trim().replace(/\?$/, "");
  const open = t.indexOf("<");
  if (open < 0 || !t.endsWith(">")) return { base: t, args: [] };
  const inner = t.slice(open + 1, -1);
  const args: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "<") depth++;
    else if (ch === ">") depth--;
    else if (ch === "," && depth === 0) {
      args.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  args.push(inner.slice(from).trim());
  return { base: t.slice(0, open), args };
}

/** The schema type a new entry for a param of this type gets; null for a type that is not compared. */
export function schemaTypeOf(
  nfType: string,
): { type: SchemaType; format: SchemaFormat } | null {
  const { base, args } = parts(nfType);
  if (base === "Boolean") return { type: "boolean", format: "" };
  if (base === "Integer") return { type: "integer", format: "" };
  if (base === "Float") return { type: "number", format: "" };
  if (STRING_TYPES.has(base)) return { type: "string", format: "" };
  if (base === "Path") return { type: "string", format: "file-path" };
  if (base === "List" || base === "Set" || base === "Bag")
    return args.length === 0 ||
      args.every((a) => SCALARS.has(a.replace(/\?$/, "")))
      ? { type: "array", format: "" }
      : null;
  if (base === "Map") return { type: "object", format: "" };
  return null;
}

/** The Nextflow type a schema entry means (the fix direction); null for arrays and objects. */
export function nextflowTypeOf(row: SchemaParamRow): string | null {
  switch (row.type) {
    case "boolean":
      return "Boolean";
    case "integer":
      return "Integer";
    case "number":
      return "Float";
    case "string":
      return PATH_FORMATS.includes(row.format) ? "Path" : "String";
    default:
      return null;
  }
}

/** Whether a param typed `nfType` matches the schema entry; a type that is not compared always agrees. */
export function typesAgree(nfType: string, row: SchemaParamRow): boolean {
  const mapped = schemaTypeOf(nfType);
  if (mapped === null) return true;
  const { base } = parts(nfType);
  switch (mapped.type) {
    case "integer":
      return row.type === "integer";
    case "number":
      return row.type === "number" || row.type === "integer";
    case "string":
      if (base === "Path")
        return row.type === "string" && PATH_FORMATS.includes(row.format);
      return row.type === "string";
    default:
      return row.type === mapped.type;
  }
}

const NUMBER = /^\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?[lLgGdDfFiI]?$/;

function numberOf(text: string): number | undefined {
  if (!NUMBER.test(text)) return undefined;
  const n = Number(text.replace(/_/g, "").replace(/[lLgGdDfFiI]$/, ""));
  return Number.isFinite(n) ? n : undefined;
}

/** A param default as a schema default: number, string and boolean literals only; undefined for anything else. */
export function schemaDefaultOf(expr: Expression): SchemaScalar | undefined {
  switch (expr.kind) {
    case "Number":
      return numberOf(expr.text);
    case "String":
      return expr.value;
    case "Boolean":
      return expr.value;
    case "Unary": {
      if (expr.operator !== "-" || expr.operand.kind !== "Number")
        return undefined;
      const n = numberOf(expr.operand.text);
      return n === undefined ? undefined : -n;
    }
    default:
      return undefined;
  }
}

/** A schema default as Nextflow source: single-quoted, escaped strings. */
export function nextflowLiteralOf(value: SchemaScalar): string {
  if (typeof value === "string")
    return `'${value
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t")}'`;
  return String(value);
}

/** Whether `value` is a value of the schema `type` (an object or array type holds no scalar default, so it isn't checked). */
export function valueFitsType(type: SchemaType, value: SchemaScalar): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "boolean":
      return typeof value === "boolean";
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "number":
      return typeof value === "number";
    default:
      return true;
  }
}
