// Which `.mmd` files are metro maps, and what is left out of an imported one before it is drawn (F-724).
import { describe, expect, it } from "vitest";
import {
  candidateMmds,
  hasMetroLine,
  withoutLogo,
} from "../../src/metro/metro-files";

const files = (...paths: string[]) => paths.map((path) => ({ path }));

describe("F-724 metro files", () => {
  it("F-724 UX-16: the main map comes first, then the others by path, without the builder's folder, modules and included pipelines", () => {
    expect(
      candidateMmds(
        files(
          "docs/b.mmd",
          "a.mmd",
          "assets/metro_map.mmd",
          "docs/a.mmd",
          "docs/a.md",
          ".nf-builder/x.mmd",
          "modules/nf-core/x/map.mmd",
          "pipelines/p/assets/metro_map.mmd",
          "sub/nextflow.config",
          "sub/assets/metro_map.mmd",
          "nextflow.config",
        ),
      ),
    ).toEqual(["assets/metro_map.mmd", "a.mmd", "docs/a.mmd", "docs/b.mmd"]);
    expect(candidateMmds(files("main.nf"))).toEqual([]);
  });

  it("F-724 UX-16: a %%metro line marks a metro map; plain Mermaid doesn't", () => {
    expect(hasMetroLine("graph LR\n  %%metro title: x\n")).toBe(true);
    expect(hasMetroLine("\t%%metro line: a | b | #fff\r\ngraph LR")).toBe(true);
    expect(hasMetroLine("graph LR\n    a --> b %%metro title: x\n")).toBe(
      false,
    );
    expect(hasMetroLine("%% metro\n%%metrology\n")).toBe(false);
  });

  it("F-724 FI-54: only logo lines are left out, and the rest keeps its bytes", () => {
    const text =
      "%%metro title: x\r\n  %%metro logo: docs/logo.png\r\n%%metro style: seqera\n%% a %%metro logo: kept\n%%metro logo: a | b";
    expect(withoutLogo(text)).toEqual({
      text: "%%metro title: x\r\n%%metro style: seqera\n%% a %%metro logo: kept\n",
      removed: true,
    });
    expect(withoutLogo("graph LR\n")).toEqual({
      text: "graph LR\n",
      removed: false,
    });
  });

  it("F-724: both are linear on one very long line", () => {
    const long = `${" ".repeat(100_000)}%%metr\n`.repeat(3);
    const started = performance.now();
    expect(hasMetroLine(long)).toBe(false);
    expect(withoutLogo(long).removed).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
