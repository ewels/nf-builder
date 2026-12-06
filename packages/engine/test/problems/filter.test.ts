import type { Diagnostic, Range } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  filterProblemGroups,
  NO_FILTER,
  type ProblemGroup,
} from "../../src/problems";

const range: Range = {
  start: 0,
  end: 1,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 2,
};
const d = (
  path: string,
  severity: Diagnostic["severity"],
  message: string,
  code: string,
): Diagnostic => ({ path, range, severity, message, code });
const group = (path: string, diagnostics: Diagnostic[]): ProblemGroup => ({
  path,
  diagnostics,
  module: null,
});

const groups = [
  group("a.nf", [
    d("a.nf", "error", "Unknown name", "undefined-name"),
    d("a.nf", "warning", "Channel is Deprecated", "deprecated-channel"),
  ]),
  group("sub/b.nf", [d("sub/b.nf", "warning", "Unused value", "unused")]),
];

describe("F-717 problem filter", () => {
  it("F-717 UX-03 ADR-0103: filterProblemGroups keeps only errors or only warnings, matches the text in message, path and rule case-insensitively, drops empty groups and keeps order", () => {
    const errors = filterProblemGroups(groups, {
      severity: "error",
      text: "",
    });
    expect(errors.map((g) => g.path)).toEqual(["a.nf"]);
    expect(errors[0]?.diagnostics.map((x) => x.code)).toEqual([
      "undefined-name",
    ]);
    const warnings = filterProblemGroups(groups, {
      severity: "warning",
      text: "",
    });
    expect(warnings.map((g) => g.path)).toEqual(["a.nf", "sub/b.nf"]);
    const byMessage = filterProblemGroups(groups, {
      severity: "all",
      text: "  DEPRECATED ",
    });
    expect(byMessage.map((g) => g.diagnostics.map((x) => x.code))).toEqual([
      ["deprecated-channel"],
    ]);
    expect(
      filterProblemGroups(groups, { severity: "all", text: "SUB/" }).map(
        (g) => g.path,
      ),
    ).toEqual(["sub/b.nf"]);
    expect(
      filterProblemGroups(groups, { severity: "all", text: "undefined-n" }).map(
        (g) => g.path,
      ),
    ).toEqual(["a.nf"]);
    expect(
      filterProblemGroups(groups, { severity: "error", text: "unused" }),
    ).toEqual([]);
  });

  it("F-717 UX-03: NO_FILTER returns the groups unchanged", () => {
    expect(NO_FILTER).toEqual({ severity: "all", text: "" });
    expect(filterProblemGroups(groups, NO_FILTER)).toEqual(groups);
  });
});
