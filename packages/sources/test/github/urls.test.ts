import { describe, expect, it } from "vitest";
import {
  GITHUB_BASES,
  orgReposUrl,
  userReposUrl,
  webCompareUrl,
} from "../../src/github/urls";

describe("github urls", () => {
  it("F-409 IO-17: webCompareUrl encodes base and head per path segment and keeps the slashes", () => {
    expect(webCompareUrl("o/n", "feat/a b", "nf-builder/2026-12-16-1")).toBe(
      "https://github.com/o/n/compare/feat/a%20b...nf-builder/2026-12-16-1?expand=1",
    );
    expect(webCompareUrl("o/n", "x#y", "z?w")).toBe(
      "https://github.com/o/n/compare/x%23y...z%3Fw?expand=1",
    );
  });

  it("F-413 IO-22: userReposUrl and orgReposUrl use the API base and encode the organisation", () => {
    expect(userReposUrl(GITHUB_BASES)).toBe(
      "https://api.github.com/user/repos",
    );
    expect(orgReposUrl("my org/x", GITHUB_BASES)).toBe(
      "https://api.github.com/orgs/my%20org%2Fx/repos",
    );
    expect(userReposUrl({ api: "/gh", raw: "/raw" })).toBe("/gh/user/repos");
  });
});
