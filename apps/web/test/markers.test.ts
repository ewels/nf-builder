import type { ParseProblem } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import { diagnosticsToMarkers, problemsToMarkers } from "../src/code/markers";

const problem = (
  line: number,
  column: number,
  endLine: number,
  endColumn: number,
  message = "bad",
): ParseProblem => ({
  source: "parser",
  message,
  line,
  column,
  endLine,
  endColumn,
});

const lines = ["one", "a😀b = )", "three"];

describe("F-208 markers", () => {
  it("F-208 AR-24: parse problems become markers on the same lines, with code-point columns converted to UTF-16", () => {
    // code points: a=1 😀=2 b=3 ' '=4 '='=5 ' '=6 ')'=7, so ')' is UTF-16 column 8
    expect(
      problemsToMarkers([problem(2, 7, 2, 8, "unexpected")], lines),
    ).toEqual([
      {
        startLineNumber: 2,
        startColumn: 8,
        endLineNumber: 2,
        endColumn: 9,
        message: "unexpected",
      },
    ]);
    expect(problemsToMarkers([problem(1, 1, 3, 3)], lines)[0]).toMatchObject({
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 3,
      endColumn: 3,
    });
  });

  it("F-208: positions beyond the text are clamped", () => {
    const [m] = problemsToMarkers([problem(9, 40, 12, 90)], lines);
    expect(m).toMatchObject({ startLineNumber: 3, endLineNumber: 3 });
    expect(m?.startColumn).toBeLessThanOrEqual(6);
    expect(m?.endColumn).toBe(6);
    expect(m?.endColumn).toBeGreaterThanOrEqual(m?.startColumn ?? 0);
    const [n] = problemsToMarkers([problem(1, 99, 1, 100)], lines);
    expect(n).toMatchObject({ startColumn: 4, endColumn: 4 });
  });
});

describe("F-321 markers", () => {
  it("F-321 UX-43: diagnostics become markers with their severity, a suggestion as information", () => {
    const at = (line: number, column: number, endColumn: number) => ({
      start: 0,
      end: 0,
      line,
      column,
      endLine: line,
      endColumn,
    });
    const make = (
      severity: "error" | "warning" | "suggestion",
      line: number,
    ) => ({
      path: "main.nf",
      range: at(line, 7, 8),
      severity,
      message: `m${line}`,
      code: "c",
    });
    expect(
      diagnosticsToMarkers(
        [make("error", 2), make("warning", 1), make("suggestion", 3)],
        lines,
      ),
    ).toEqual([
      {
        startLineNumber: 2,
        startColumn: 8,
        endLineNumber: 2,
        endColumn: 9,
        message: "m2",
        severity: "error",
      },
      {
        startLineNumber: 1,
        startColumn: 4,
        endLineNumber: 1,
        endColumn: 4,
        message: "m1",
        severity: "warning",
      },
      {
        startLineNumber: 3,
        startColumn: 6,
        endLineNumber: 3,
        endColumn: 6,
        message: "m3",
        severity: "info",
      },
    ]);
  });
});
