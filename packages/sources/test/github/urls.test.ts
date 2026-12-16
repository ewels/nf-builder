import { describe, expect, it } from "vitest";
import { webCompareUrl } from "../../src/github/urls";

describe("github urls", () => {
  it("F-409 IO-17: webCompareUrl encodes base and head per path segment and keeps the slashes", () => {
    expect(webCompareUrl("o/n", "feat/a b", "nf-builder/2026-12-16-1")).toBe(
      "https://github.com/o/n/compare/feat/a%20b...nf-builder/2026-12-16-1?expand=1",
    );
    expect(webCompareUrl("o/n", "x#y", "z?w")).toBe(
      "https://github.com/o/n/compare/x%23y...z%3Fw?expand=1",
    );
  });
});
