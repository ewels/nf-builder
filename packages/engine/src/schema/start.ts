// The form a new nextflow_schema.json starts from (F-602, F-721). Type imports only, so the page bundle can use it.
import type { SchemaForm, SchemaParamRow } from "@nf-builder/lang-core";

/** One group with the params block's params. */
export function formFromOffers(entries: readonly SchemaParamRow[]): SchemaForm {
  if (entries.length === 0) return { groups: [], ungrouped: [] };
  return {
    groups: [
      {
        origin: null,
        key: "parameters",
        title: "Parameters",
        description: "",
        params: entries,
      },
    ],
    ungrouped: [],
  };
}
