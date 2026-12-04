import { describe, expect, it } from "vitest";
import {
  type DocsPublishing,
  pagesSetupLine,
  planDocsPublishing,
  withDocsPublishing,
} from "../src/index";

const DOCS: DocsPublishing = {
  files: [
    { path: ".github/workflows/docs.yml", text: "name: Docs\n" },
    { path: "docs/output.md", text: "o\n" },
    { path: "docs/usage.md", text: "u\n" },
  ],
  readme:
    "## Documentation\n\nText.\n\nOne-time setup: in the repository's Settings → Pages, set Source to GitHub Actions.\n",
};

const apply = (files: Map<string, string>): void => {
  const plan = planDocsPublishing((p) => files.get(p), DOCS);
  for (const f of [...plan.creates, ...(plan.readme ? [plan.readme] : [])]) {
    files.set(f.path, f.text);
  }
};

describe("F-606 docs publishing planner", () => {
  it("F-606 FI-40 FI-42: withDocsPublishing on a template adds the three files and appends the section after a blank line", () => {
    const out = withDocsPublishing(
      [
        { path: "README.md", text: "# T\n" },
        { path: "main.nf", text: "x\n" },
      ],
      DOCS,
    );
    expect(out.map((f) => f.path)).toEqual([
      ".github/workflows/docs.yml",
      "README.md",
      "docs/output.md",
      "docs/usage.md",
      "main.nf",
    ]);
    expect(out.find((f) => f.path === "README.md")?.text).toBe(
      `# T\n\n${DOCS.readme}`,
    );
    expect(pagesSetupLine(DOCS)).toContain("Settings → Pages");
  });

  it("F-606 FI-43: plan never overwrites an existing docs file (kept); leaves a README that has the setup line; creates README.md when absent", () => {
    const keep = planDocsPublishing(
      (p) =>
        p === "docs/usage.md"
          ? "mine"
          : p === "README.md"
            ? `# T\n${pagesSetupLine(DOCS)}\n`
            : undefined,
      DOCS,
    );
    expect(keep.kept).toEqual(["docs/usage.md"]);
    expect(keep.creates.map((f) => f.path)).toEqual([
      ".github/workflows/docs.yml",
      "docs/output.md",
    ]);
    expect(keep.readme).toBeNull();
    const none = planDocsPublishing(() => undefined, DOCS);
    expect(none.creates.map((f) => f.path)).toContain("README.md");
    expect(none.creates.find((f) => f.path === "README.md")?.text).toBe(
      DOCS.readme,
    );
    expect(none.readme).toBeNull();
    const append = planDocsPublishing(
      (p) => (p === "README.md" ? "# T" : undefined),
      DOCS,
    );
    expect(append.readme?.text).toBe(`# T\n\n${DOCS.readme}`);
  });

  it("F-606: planning again after applying adds nothing", () => {
    const files = new Map([["README.md", "# T\n"]]);
    apply(files);
    const again = planDocsPublishing((p) => files.get(p), DOCS);
    expect(again.creates).toEqual([]);
    expect(again.readme).toBeNull();
    expect(again.kept).toHaveLength(3);
  });
});
