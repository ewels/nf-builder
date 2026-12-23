// What a schema page says about its file, and which files the schema links (F-715, FI-10, FI-12, FI-13).
import type {
  SchemaForm,
  SchemaParamRow,
  SchemaView,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../diagnostics/schema";

export interface SchemaSummary {
  readonly kind: "params" | "rows";
  readonly title: "Pipeline parameter schema" | "Samplesheet schema";
  /** Params: the groups; rows: 0. */
  readonly groups: number;
  /** Params: every parameter, ungrouped included; rows: the columns. */
  readonly entries: number;
  readonly required: number;
  readonly usedBy: readonly string[];
}

/** Every parameter of a form: the groups' in order, then the ungrouped ones. */
const allParams = (form: SchemaForm): SchemaParamRow[] => [
  ...form.groups.flatMap((g) => g.params),
  ...form.ungrouped,
];

/** The counts of a readable schema; null when the file has neither a form nor rows. */
export function schemaSummary(view: SchemaView): SchemaSummary | null {
  if (view.mode === "rows") {
    if (view.rows === null) return null;
    return {
      kind: "rows",
      title: "Samplesheet schema",
      groups: 0,
      entries: view.rows.columns.length,
      required: view.rows.columns.filter((c) => c.required).length,
      usedBy: view.usedBy,
    };
  }
  if (view.form === null) return null;
  const params = allParams(view.form);
  return {
    kind: "params",
    title: "Pipeline parameter schema",
    groups: view.form.groups.length,
    entries: params.length,
    required: params.filter((p) => p.required).length,
    usedBy: view.usedBy,
  };
}

export interface SchemaStatus {
  readonly tone: "success" | "warning" | "danger";
  readonly text: string;
}

/** The header badge: the file's state in a word or two (FI-12). */
export function schemaStatus(view: SchemaView): SchemaStatus {
  switch (view.status) {
    case "missing":
      return { tone: "warning", text: "No schema file" };
    case "invalid-json":
      return { tone: "danger", text: "Invalid JSON" };
    case "not-object":
      return { tone: "danger", text: "Not an object" };
    case "not-array":
      return { tone: "danger", text: "Not an array" };
    case "ok":
      break;
  }
  const errors = view.diagnostics.filter((d) => d.severity === "error").length;
  if (errors > 0)
    return {
      tone: "danger",
      text: errors === 1 ? "1 error" : `${errors} errors`,
    };
  if (view.draft === "draft-07") return { tone: "warning", text: "Draft-07" };
  if (view.draft === "other") return { tone: "warning", text: "Other draft" };
  return { tone: "success", text: "Valid 2020-12" };
}
