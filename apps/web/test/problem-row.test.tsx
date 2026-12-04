import type { Diagnostic } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProblemRow } from "../src/problems/problem-row";

const outOfDate: Diagnostic = {
  path: "assets/metro_map.mmd",
  range: { start: 0, end: 10, line: 1, column: 1, endLine: 1, endColumn: 11 },
  severity: "warning",
  message:
    "Metro map out of date: assets/metro_map.mmd was edited by hand, so it no longer follows the canvas.",
  code: "metro-out-of-date",
  action: { kind: "regenerateMetroMap" },
};

const row = (over: Partial<Parameters<typeof ProblemRow>[0]> = {}) =>
  renderToStaticMarkup(
    <ProblemRow
      diagnostic={outOfDate}
      index={0}
      tabIndexGo={0}
      tabIndexFix={-1}
      applying={false}
      onGo={() => undefined}
      onFix={() => undefined}
      onDescribe={() => undefined}
      onAction={() => undefined}
      onFocusPart={() => undefined}
      {...over}
    />,
  );

describe("F-607 problem row", () => {
  it("F-607 FI-52: a metro-out-of-date row offers Regenerate…, not in read-only", () => {
    expect(row()).toContain("Regenerate…");
    expect(row()).toContain('aria-haspopup="dialog"');
    expect(row({ readOnly: true })).not.toContain("Regenerate…");
    expect(
      row({ diagnostic: { ...outOfDate, action: undefined } }),
    ).not.toContain("Regenerate…");
  });
});
