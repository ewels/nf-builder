// Which parameters `nextflow_schema.json` has and describes (LA-53, LA-54), read through the schema model (F-602).
import type { LintSchema } from "@nf-builder/lang-core";
import { readSchema, rowOfEntry } from "../schema/document";

export const SCHEMA_PATH = "nextflow_schema.json";

/** Every param (`names`) and the ones with a non-empty `description`; null when the text isn't a JSON object. */
export function schemaParams(text: string | null): LintSchema | null {
  if (text === null)
    return { exists: false, described: new Set(), names: new Set() };
  const doc = readSchema(text);
  if (doc.status !== "ok") return null;
  const described = new Set<string>();
  const names = new Set<string>();
  for (const { name, row } of doc.params) {
    names.add(name);
    if (row.description.trim() !== "") described.add(name);
  }
  // a draft-07 `definitions` next to `$defs` still describes params
  const other = doc.defsKey === "$defs" ? "definitions" : null;
  const container = doc.root?.members.find((m) => m.key === other)?.value;
  if (container?.kind === "object")
    for (const group of container.members)
      if (group.value.kind === "object") {
        const props = group.value.members.find(
          (m) => m.key === "properties",
        )?.value;
        if (props?.kind === "object")
          for (const m of props.members) {
            names.add(m.key);
            if (rowOfEntry(m.key, m.value, false).description.trim() !== "")
              described.add(m.key);
          }
      }
  return { exists: true, described, names };
}
