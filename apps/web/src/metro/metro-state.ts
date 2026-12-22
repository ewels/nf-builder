// What `assets/metro_map.mmd` is, for the Metro map page and the Regenerate dialog (F-716, F-720, FI-55, ADR 0097).
import { readMetroHeader } from "@nf-builder/engine";

export type MetroFileState = "drawn" | "edited" | "unmarked";

/** Where the map comes from, by state. */
export const METRO_COPY: Record<MetroFileState, string> = {
  drawn:
    "Drawn from the entry workflow by nf-metro. Each line runs to a final step.",
  edited: "Edited by hand, so it no longer follows the canvas.",
  unmarked: "Not made by nf-builder, so it isn't redrawn.",
};

/** The state of the map text: no marker line, a marker whose hash no longer matches what follows it, or the builder's own. */
export function metroFileState(mmd: string | null): MetroFileState {
  const header = mmd === null ? null : readMetroHeader(mmd);
  if (header === null) return "unmarked";
  return header.hash === header.bodyHash ? "drawn" : "edited";
}

/** The page bar's badge; out of date wins, as it asks for something to be done. */
export function metroBadge(
  state: MetroFileState,
  outOfDate: boolean,
): {
  readonly tone: "neutral" | "success" | "warning";
  readonly text: string;
} {
  if (outOfDate) return { tone: "warning", text: "Out of date" };
  if (state === "edited") return { tone: "neutral", text: "Edited by hand" };
  if (state === "unmarked")
    return { tone: "neutral", text: "Not made by nf-builder" };
  return { tone: "success", text: "Follows the workflow" };
}
