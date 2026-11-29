// Which parameters `nextflow_schema.json` describes (LA-53, LA-54). F-602 replaces this with the schema model.
import type { LintSchema } from "@nf-builder/lang-core";

export const SCHEMA_PATH = "nextflow_schema.json";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The parameters with a non-empty `description`, in `properties`, `$defs` or `definitions`; null when the text isn't a JSON object. */
export function schemaParams(text: string | null): LintSchema | null {
  if (text === null) return { path: SCHEMA_PATH, described: new Set() };
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(root)) return null;
  const described = new Set<string>();
  const read = (holder: unknown): void => {
    if (!isObject(holder) || !isObject(holder.properties)) return;
    for (const [name, entry] of Object.entries(holder.properties))
      if (
        isObject(entry) &&
        typeof entry.description === "string" &&
        entry.description.trim() !== ""
      )
        described.add(name);
  };
  read(root);
  for (const key of ["$defs", "definitions"]) {
    const groups = root[key];
    if (isObject(groups))
      for (const group of Object.values(groups)) read(group);
  }
  return { path: SCHEMA_PATH, described };
}
