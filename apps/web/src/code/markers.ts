// Parse problems as Monaco markers (F-208, AR-24). The engine counts columns in code points; Monaco counts UTF-16 units.
import type { Diagnostic, ParseProblem } from "@nf-builder/engine";

interface MarkerSpec {
  readonly startLineNumber: number;
  readonly startColumn: number;
  readonly endLineNumber: number;
  readonly endColumn: number;
  readonly message: string;
}

/** The last line number that exists, at most `line`. */
const clampLine = (line: number, lines: readonly string[]): number =>
  Math.max(1, Math.min(Math.floor(line), lines.length));

/** The 1-based UTF-16 column of a 1-based code-point column on `text`, clamped to the end of the line. */
function utf16Column(text: string, column: number): number {
  let units = 0;
  let points = 0;
  for (const point of text) {
    if (points >= column - 1) break;
    units += point.length;
    points++;
  }
  return units + 1;
}

type Located = Pick<
  ParseProblem,
  "message" | "line" | "column" | "endLine" | "endColumn"
>;

export function problemsToMarkers(
  problems: readonly Located[],
  lines: readonly string[],
): MarkerSpec[] {
  return problems.map((p) => {
    const startLine = clampLine(p.line, lines);
    const endLine = Math.max(startLine, clampLine(p.endLine, lines));
    const startColumn = utf16Column(lines[startLine - 1] ?? "", p.column);
    let endColumn = utf16Column(lines[endLine - 1] ?? "", p.endColumn);
    if (endLine === startLine && endColumn < startColumn)
      endColumn = startColumn;
    return {
      startLineNumber: startLine,
      startColumn,
      endLineNumber: endLine,
      endColumn,
      message: p.message,
    };
  });
}

/** Monaco's `MarkerSeverity` values, kept here so this module needs no editor. */
const SEVERITY = { error: 8, warning: 4, suggestion: 2 } as const;

export interface DiagnosticMarker extends MarkerSpec {
  readonly severity: number;
}

/** Draft lints as markers with a Monaco severity (F-321, UX-43): a suggestion is shown as information. */
export function diagnosticsToMarkers(
  list: readonly Diagnostic[],
  lines: readonly string[],
): DiagnosticMarker[] {
  const markers = problemsToMarkers(
    list.map((d) => ({
      message: d.message,
      line: d.range.line,
      column: d.range.column,
      endLine: d.range.endLine,
      endColumn: d.range.endColumn,
    })),
    lines,
  );
  return markers.map((m, i) => ({
    ...m,
    severity: SEVERITY[(list[i] as Diagnostic).severity],
  }));
}
