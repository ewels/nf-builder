import type { Diagnostic } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { detailsStatus } from "../../src/details/status";

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const d = (severity: Diagnostic["severity"]): Diagnostic => ({
  path: "main.nf",
  range,
  severity,
  message: "m",
  code: "c",
});

describe("F-713 details status", () => {
  it("F-713 UX-30: no errors or warnings gives Valid for Nextflow 26.10; else N problems; suggestions don't count", () => {
    expect(detailsStatus([], "26.10")).toEqual({
      valid: true,
      text: "Valid for Nextflow 26.10",
    });
    expect(detailsStatus([d("suggestion")], "26.10").valid).toBe(true);
    expect(detailsStatus([d("error")], "26.10")).toEqual({
      valid: false,
      text: "1 problem",
    });
    expect(
      detailsStatus([d("error"), d("warning"), d("suggestion")], "26.10"),
    ).toEqual({ valid: false, text: "2 problems" });
  });
});
