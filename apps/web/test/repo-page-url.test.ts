import { describe, expect, it } from "vitest";
import { repoPageUrl } from "../src/github/repo-page-url";

describe("F-410 UX-63 ADR-0123 repoPageUrl", () => {
  it("F-410 UX-63: the repository itself on the default branch", () => {
    expect(repoPageUrl("acme/rnaseq", null)).toBe(
      "https://github.com/acme/rnaseq",
    );
  });

  it("F-410 UX-63: /tree/<ref> for a branch, keeping the slashes of a branch name", () => {
    expect(repoPageUrl("acme/rnaseq", "dev")).toBe(
      "https://github.com/acme/rnaseq/tree/dev",
    );
    expect(repoPageUrl("acme/rnaseq", "nf-builder/2026-12-16")).toBe(
      "https://github.com/acme/rnaseq/tree/nf-builder/2026-12-16",
    );
  });

  it("F-410 UX-63: each segment is percent-encoded", () => {
    expect(repoPageUrl("acme/rnaseq", "fix #1/a b?c")).toBe(
      "https://github.com/acme/rnaseq/tree/fix%20%231/a%20b%3Fc",
    );
  });

  it("F-410 UX-63: no link when the repository isn't owner/name", () => {
    expect(repoPageUrl("not a repo", "main")).toBeNull();
  });
});
