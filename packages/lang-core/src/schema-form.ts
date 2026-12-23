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

/** A column of a samplesheet schema (F-603, FI-13): a row of `items.properties`; `hidden` and `helpText` are kept, not shown. */
export interface SamplesheetColumn extends SchemaParamRow {
  /** nf-schema's `exists` key: the cell names a file that must exist. */
  readonly exists: boolean;
  /** nf-schema's `errorMessage`; "" when absent. */
  readonly errorMessage: string;
}

/** The columns of a samplesheet schema, in file order. */
export interface SamplesheetForm {
  readonly columns: readonly SamplesheetColumn[];
}

/** The record type a samplesheet schema matches, through a `Channel<R>` param of the params block (F-603). */
export interface SamplesheetLinkView {
  readonly param: string;
  /** The record's name and the file it is declared in; null when the param's type names no record. */
  readonly record: string | null;
  readonly recordPath: string | null;
}

export interface SchemaView {
  readonly status:
    | "ok"
    | "missing"
    | "invalid-json"
    | "not-object"
    | "not-array";
  /** `params`: the root nextflow_schema.json; `rows`: a samplesheet schema (F-603). */
  readonly mode: "params" | "rows";
  /** Rows mode: the columns; null when the file isn't a readable samplesheet schema. */
  readonly rows: SamplesheetForm | null;
  /** Rows mode: the record the schema matches, if any. */
  readonly link: SamplesheetLinkView | null;
  /** Params mode: the params whose entry names a samplesheet schema, as param to path. */
  readonly samplesheets: Readonly<Record<string, string>>;
  readonly draft: "2020-12" | "draft-07" | "other" | null;
  readonly form: SchemaForm | null;
  readonly offers: readonly SchemaOffer[];
  /** The schema file's own diagnostics, for row badges. */
  readonly diagnostics: readonly Diagnostic[];
  /** Param name to the range of its entry. */
  readonly ranges: Readonly<Record<string, Range>>;
  /** Params mode: the entry script that reads the params; rows mode: `nextflow_schema.json` when a param links the sheet, else empty (F-715). */
  readonly usedBy: readonly string[];
  /** Rows mode: each column's nf-schema `meta` names, read-only (F-715, ADR 0096); `{}` in params mode. */
  readonly meta: Readonly<Record<string, readonly string[]>>;
}

/** A param that can name a samplesheet schema (F-721). */
export interface SamplesheetParamView {
  readonly name: string;
  /** The type as written; "" for a param only the schema has, or an untyped one. */
  readonly type: string;
  /** The record of `Channel<R>`; `columns` counts its typed fields. */
  readonly record: {
    readonly name: string;
    readonly path: string;
    readonly columns: number;
  } | null;
  /** The `schema` value now; null when there is none. */
  readonly linked: string | null;
  /** Its entry in nextflow_schema.json isn't an object, so no file can be linked. */
  readonly badEntry?: true;
}

/** A param whose schema entry names a samplesheet schema (F-721). */
export interface SamplesheetRow {
  readonly param: string;
  /** The `schema` value as written. */
  readonly value: string;
  /** The project path; null when the value isn't one. */
  readonly path: string | null;
  readonly status: "ok" | "missing" | "invalid" | "outside";
  readonly columns: number | null;
  readonly record: { readonly name: string; readonly path: string } | null;
  readonly warnings: number;
  readonly suggestions: number;
}

/** What the Samplesheets page shows (F-721, FI-13). */
export interface SamplesheetsView {
  readonly script: string;
  readonly schema: "ok" | "missing" | "unreadable";
  readonly linked: readonly SamplesheetRow[];
  readonly unlinked: readonly {
    readonly path: string;
    readonly columns: number;
  }[];
  /** Params that can name a file. */
  readonly params: readonly SamplesheetParamView[];
  /** JSON files a param can be linked to; `accepted`: the samplesheet reader takes it. */
  readonly files: readonly {
    readonly path: string;
    readonly accepted: boolean;
  }[];
}
