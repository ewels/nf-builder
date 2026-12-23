// The metro-out-of-date warning (F-607, FI-52): a hand-edited map no longer follows the canvas once the map the
// builder would generate now differs from the one the marker was made for.
import type { Diagnostic } from "@nf-builder/lang-core";
import type { Projector } from "../projection/project";
import { isHandEdited, readMetroHeader } from "./format";
import { type MetroSource, metroMapText } from "./generate";
import { METRO_MMD_PATH } from "./paths";

export const METRO_OUT_OF_DATE = "metro-out-of-date";

export function metroDiagnostics(
  text: string,
  source: MetroSource,
  projector: Projector,
): Diagnostic[] {
  if (!isHandEdited(text)) return [];
  const header = readMetroHeader(text);
  const marker = header?.workflowHash ?? header?.hash;
  // settings don't make a map out of date: compare the maps without them
  const now = metroMapText(source, projector, { settings: null });
  if (now === null || readMetroHeader(now)?.hash === marker) return [];
  const end = text.indexOf("\n") < 0 ? text.length : text.indexOf("\n");
  return [
    {
      path: METRO_MMD_PATH,
      range: {
        start: 0,
        end,
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: end + 1,
      },
      severity: "warning",
      message: `Metro map out of date: ${METRO_MMD_PATH} was edited by hand, so it no longer follows the canvas.`,
      code: METRO_OUT_OF_DATE,
      action: { kind: "regenerateMetroMap" },
    },
  ];
}
