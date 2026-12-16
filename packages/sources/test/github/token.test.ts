import { describe, expect, it } from "vitest";
import { TOKEN_PAGE_URL, tokenProblem } from "../../src/github/token";

describe("token text", () => {
  it("F-402 IO-15: tokenProblem accepts a trimmed fine-grained or classic token and refuses empty text, inner whitespace or line breaks and non-ASCII; no message contains the input", () => {
    for (const ok of [
      "github_pat_11ABCDEFG0abcdefghijkl_mnopqrstuvwxyz0123456789",
      `  ghp_${"a1".repeat(18)}\n`,
    ])
      expect(tokenProblem(ok)).toBeNull();
    const bad = [
      "",
      "   ",
      "ghp_ab cd",
      "ghp_ab\ncd",
      "ghp_é1234",
      "ghp_\u0000x",
    ];
    for (const text of bad) {
      const problem = tokenProblem(text);
      expect(problem).not.toBeNull();
      if (text.trim() !== "") expect(problem).not.toContain(text.trim());
    }
    expect(TOKEN_PAGE_URL).toMatch(/^https:\/\/github\.com\//);
  });

  it("F-413 step 5 IO-15: TOKEN_PAGE_URL opens github.com/settings/personal-access-tokens/new with name=nf-builder, a description, contents=write, workflows=write and repository_creation=write, and no administration parameter", () => {
    const url = new URL(TOKEN_PAGE_URL);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://github.com/settings/personal-access-tokens/new",
    );
    const q = url.searchParams;
    expect(q.get("name")).toBe("nf-builder");
    expect(q.get("description")).toBe(
      "Sync Nextflow pipelines from nf-builder",
    );
    expect(q.get("contents")).toBe("write");
    expect(q.get("workflows")).toBe("write");
    expect(q.get("repository_creation")).toBe("write");
    expect([...q.keys()].some((k) => /admin/i.test(k))).toBe(false);
  });
});
