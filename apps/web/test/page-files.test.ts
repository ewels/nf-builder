import { describe, expect, it } from "vitest";
import { missingPages, pageForPath } from "../src/shell/page-files";

describe("pageForPath", () => {
  it.each([
    ["nextflow_schema.json", "params"],
    ["assets/metro_map.mmd", "metro"],
    ["nextflow.config", "config"],
    ["conf/base.config", "config"],
    ["workflows/nf-core/rnaseq/nextflow.config", "config"],
    ["modules/nf-core/fastqc/nextflow.config", "config"],
    ["nf-test.config", null],
    ["tests/nextflow_schema.json", null],
    ["assets/schema_input.json", null],
    ["assets/other.mmd", null],
    ["package.json", null],
    ["main.nf", null],
    [".github/workflows/docs.yml", null],
    ["docs/usage.md", null],
  ])("F-720 step 1 UX-20 ADR-0132: %s opens on %s", (path, page) => {
    expect(pageForPath(path)).toBe(page);
  });
});

describe("missingPages", () => {
  it("F-719 step 1: only Params, Metro map and Docs site are marked while missing", () => {
    expect([...missingPages([])]).toEqual(["params", "metro", "docs"]);
    expect([
      ...missingPages(
        [
          "nextflow_schema.json",
          "assets/metro_map.mmd",
          ".github/workflows/docs.yml",
        ].map((path) => ({ path })),
      ),
    ]).toEqual([]);
  });
});
