// The `nextflow_schema.json` builder's model (F-602, FI-10 to FI-12): plain data that crosses the worker boundary.
import type { Range } from "./ast/range.ts";
import type { Diagnostic } from "./diagnostic.ts";

export type SchemaType =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "object"
  | "array";
export type SchemaFormat =
  | ""
  | "file-path"
  | "directory-path"
  | "path"
  | "file-path-pattern";
export type SchemaScalar = string | number | boolean;

export interface SchemaParamRow {
  /** The name it was read as; null for a new row. */
  readonly origin: string | null;
  readonly name: string;
  readonly type: SchemaType;
  /** null: no default (nf-schema wants the key omitted, never null). */
  readonly default: SchemaScalar | null;
  /** "" when absent. */
  readonly description: string;
  readonly helpText: string;
  readonly enum: readonly SchemaScalar[] | null;
  readonly pattern: string;
  readonly format: SchemaFormat;
  /** Stored in the group's `required` array. */
  readonly required: boolean;
  readonly hidden: boolean;
  /** false: a type list, a `$ref` and the like; kept as written. */
  readonly editable: boolean;
}

export interface SchemaGroupRow {
  readonly origin: string | null;
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly params: readonly SchemaParamRow[];
}

export interface SchemaForm {
  readonly groups: readonly SchemaGroupRow[];
  /** The top-level `properties`. */
  readonly ungrouped: readonly SchemaParamRow[];
}

/** A param of the params block that the schema doesn't have. */
export interface SchemaOffer {
  readonly name: string;
  readonly entry: SchemaParamRow;
  readonly range: Range;
}

export interface SchemaView {
  readonly status: "ok" | "missing" | "invalid-json" | "not-object";
  readonly draft: "2020-12" | "draft-07" | "other" | null;
  readonly form: SchemaForm | null;
  readonly offers: readonly SchemaOffer[];
  /** The schema file's own diagnostics, for row badges. */
  readonly diagnostics: readonly Diagnostic[];
  /** Param name to the range of its entry. */
  readonly ranges: Readonly<Record<string, Range>>;
}
