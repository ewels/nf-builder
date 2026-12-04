// What the schema tab shows (F-602, FI-10 to FI-12): the form, the params the schema lacks, and the file's diagnostics.
import type {
  Diagnostic,
  SchemaOffer,
  SchemaView,
} from "@nf-builder/lang-core";
import { readSchema } from "./document";
import { rangeIn } from "./validate";

export function schemaView(input: {
  /** The file's text; null when there is no schema file. */
  readonly text: string | null;
  readonly offers: readonly SchemaOffer[];
  readonly diagnostics: readonly Diagnostic[];
}): SchemaView {
  const { text, offers, diagnostics } = input;
  if (text === null)
    return {
      status: "missing",
      draft: null,
      form: { groups: [], ungrouped: [] },
      offers,
      diagnostics,
      ranges: {},
    };
  const doc = readSchema(text);
  if (doc.status !== "ok")
    return {
      status: doc.status,
      draft: null,
      form: null,
      offers: [],
      diagnostics,
      ranges: {},
    };
  const ranges: Record<string, ReturnType<typeof rangeIn>> = {};
  for (const loc of doc.params)
    if (!(loc.name in ranges))
      ranges[loc.name] = rangeIn(text, {
        start: loc.member.keyRange.start,
        end: loc.member.valueRange.end,
      });
  return {
    status: "ok",
    draft: doc.draft,
    form: doc.form,
    offers,
    diagnostics,
    ranges,
  };
}
