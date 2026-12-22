import { describe, expect, it } from "vitest";
import { fileSearchRows } from "../../src/index";

const file = (path: string) => ({
  path,
  language: "nextflow" as const,
  status: "modelled" as const,
  problems: 0,
});
const files = [
  "main.nf",
  "nextflow.config",
  "README.md",
  ".gitignore",
  "conf/base.config",
  "modules/local/greet/main.nf",
  "modules/nf-core/wc/main.nf",
  "modules/nf-core/wc/meta.yml",
  "docs/main.nf.md",
  "assets/file10.txt",
  "assets/file2.txt",
].map(file);

const paths = (query: string) =>
  fileSearchRows({ files, registry: [], query })?.map((r) => r.path) ?? null;

describe("file search (UX-16, ADR-0130)", () => {
  it("UX-16 ADR-0130: a blank query is no search", () => {
    expect(paths("")).toBeNull();
    expect(paths("  \t ")).toBeNull();
  });

  it("UX-16 ADR-0130: results are flat file rows with their position in the results", () => {
    const rows = fileSearchRows({
      files,
      registry: [{ path: "modules/nf-core/wc", module: "nf-core/wc" }],
      query: "meta",
    });
    expect(rows).toEqual([
      {
        path: "modules/nf-core/wc/meta.yml",
        name: "meta.yml",
        level: 1,
        setSize: 1,
        posInSet: 1,
        parent: null,
        readOnly: expect.anything(),
        kind: "file",
        expanded: null,
        language: "nextflow",
        registry: null,
        problems: 0,
        failed: false,
      },
    ]);
    const many = fileSearchRows({ files, registry: [], query: "file" });
    expect(many?.map((r) => [r.posInSet, r.setSize])).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("UX-16 ADR-0130: a path that is also a folder is not a result", () => {
    const rows = fileSearchRows({
      files: [file("a"), file("a/b")],
      registry: [],
      query: "a",
    });
    expect(rows?.map((r) => r.path)).toEqual(["a/b"]);
  });

  it("UX-16 ADR-0130: plain text is a case-insensitive substring of / plus the path; names first, then natural order", () => {
    expect(paths("readme")).toEqual(["README.md"]);
    expect(paths("modules/")).toEqual([
      "modules/local/greet/main.nf",
      "modules/nf-core/wc/main.nf",
      "modules/nf-core/wc/meta.yml",
    ]);
    expect(paths("file")).toEqual(["assets/file2.txt", "assets/file10.txt"]);
    // the name matches first, a path-only match after
    expect(paths("config")).toEqual(["conf/base.config", "nextflow.config"]);
    expect(paths("conf")).toEqual(["conf/base.config", "nextflow.config"]);
    expect(paths("wc")).toEqual([
      "modules/nf-core/wc/main.nf",
      "modules/nf-core/wc/meta.yml",
    ]);
    expect(paths("ma")?.[0]).toBe("docs/main.nf.md");
    expect(paths("doc")).toEqual(["docs/main.nf.md"]);
  });

  it("UX-16 ADR-0130: a leading / or ./ anchors plain text to the project root", () => {
    const rows = (query: string) =>
      fileSearchRows({
        files: [
          file("main.nf"),
          file("main.nf.md"),
          file("a/main.nf"),
          file("modules/x.nf"),
          file("a/modules/y.nf"),
        ],
        registry: [],
        query,
      })?.map((r) => r.path);
    expect(rows("/main.nf")).toEqual(["main.nf", "main.nf.md"]);
    expect(rows("./MAIN.NF")).toEqual(["main.nf", "main.nf.md"]);
    expect(rows("/nf")).toEqual([]);
    expect(rows("!/modules/")).toEqual([
      "a/main.nf",
      "a/modules/y.nf",
      "main.nf",
      "main.nf.md",
    ]);
  });

  it("UX-16 ADR-0130: a file named exactly as a plain term comes first, shallowest first", () => {
    const rows = (query: string) =>
      fileSearchRows({
        files: [
          file("conf/nextflow.config.bak"),
          file("modules/x/nextflow.config"),
          file("b/nextflow.config"),
          file("a/b/nextflow.config"),
          file("nextflow.config"),
        ],
        registry: [],
        query,
      })?.map((r) => r.path);
    const expected = [
      "nextflow.config",
      "b/nextflow.config",
      "a/b/nextflow.config",
      "modules/x/nextflow.config",
      "conf/nextflow.config.bak",
    ];
    expect(rows("Nextflow.config")).toEqual(expected);
    // every other term still has to match
    expect(rows("nextflow.config x/")).toEqual(["modules/x/nextflow.config"]);
    // an excluded name is no exact match
    expect(rows("config !bak")?.[0]).toBe("a/b/nextflow.config");
  });

  it("UX-16 ADR-0130: a file whose name matches comes before one that matches by its folders", () => {
    const rows = fileSearchRows({
      files: [file("abc/x.txt"), file("z/abc.txt")],
      registry: [],
      query: "abc",
    });
    expect(rows?.map((r) => r.path)).toEqual(["z/abc.txt", "abc/x.txt"]);
  });

  it("UX-16 ADR-0130: a glob without a slash matches the whole file name in any folder, dotfiles too", () => {
    expect(paths("*.NF")).toEqual([
      "main.nf",
      "modules/local/greet/main.nf",
      "modules/nf-core/wc/main.nf",
    ]);
    expect(paths("main*")).toContain("docs/main.nf.md");
    expect(paths("ain*")).toEqual([]);
    expect(paths("*ignore")).toEqual([".gitignore"]);
    expect(paths("*.{yml,md}")).toEqual([
      "docs/main.nf.md",
      "modules/nf-core/wc/meta.yml",
      "README.md",
    ]);
    expect(paths("file?.txt")).toEqual(["assets/file2.txt"]);
    expect(paths("file[0-9][0-9].txt")).toEqual(["assets/file10.txt"]);
  });

  it("UX-16 ADR-0130: a glob with a slash matches from any folder down; / or ./ anchors it; a trailing / takes what is below", () => {
    expect(paths("modules/**/main.nf")).toEqual([
      "modules/local/greet/main.nf",
      "modules/nf-core/wc/main.nf",
    ]);
    expect(paths("wc/*.yml")).toEqual(["modules/nf-core/wc/meta.yml"]);
    expect(paths("/*.config")).toEqual(["nextflow.config"]);
    expect(paths("./*.config")).toEqual(["nextflow.config"]);
    expect(paths("/wc/*")).toEqual([]);
    expect(paths("nf-*/")).toEqual([
      "modules/nf-core/wc/main.nf",
      "modules/nf-core/wc/meta.yml",
    ]);
  });

  it("UX-16 ADR-0130: terms must all match; ! excludes; a lone ! is ignored", () => {
    expect(paths("main local")).toEqual(["modules/local/greet/main.nf"]);
    expect(paths("*.nf !modules/")).toEqual(["main.nf"]);
    expect(paths("main !*.nf")).toEqual(["docs/main.nf.md"]);
    expect(paths("*.config !/*.config")).toEqual(["conf/base.config"]);
    expect(paths("!")).toHaveLength(files.length);
    expect(paths("! readme")).toEqual(["README.md"]);
  });
});
