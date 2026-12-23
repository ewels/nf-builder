// The map's title: the string `manifest.name` of the root nextflow.config (F-607, FI-50).
import { readValue } from "../config/values";
import type { EditState } from "../edit/apply";
import { occurrences } from "../edit/config/locate";

export function manifestName(state: Pick<EditState, "model">): string | null {
  const source = state.model.file("nextflow.config")?.source;
  if (source?.language !== "config" || source.ast === null) return null;
  const found = occurrences(source.ast, { profile: null, selector: null }, [
    "manifest",
    "name",
  ]);
  const last = found[found.length - 1];
  if (last === undefined) return null;
  const value = readValue(last.node.value, "string");
  if (value?.kind !== "string") return null;
  // one line, without the control characters XML 1.0 can't hold (they would leave the SVG ill-formed); anything else
  // stays as written, so a map without settings keeps its bytes
  const text = value.value
    .replace(/[\r\n]+/g, " ")
    .replace(/(?![\t\x7f-\x9f])\p{Cc}/gu, " ")
    .trim();
  return text === "" ? null : text;
}
