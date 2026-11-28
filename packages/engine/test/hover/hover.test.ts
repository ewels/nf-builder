import { readFileSync } from "node:fs";
import type { ScriptCatalogue, ScriptSourceFile } from "@nf-builder/lang-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  formatSignature,
  type HoverResult,
  hoverAt,
  lexicalHover,
} from "../../src/hover/hover";
import { installedPacks } from "../../src/packs";
import { createSourceFile } from "../../src/source/source-file";

const template = (path: string) =>
  readFileSync(
    new URL(
      `../../../lang-2610/templates/samplesheet-multiqc/${path}`,
      import.meta.url,
    ),
    "utf8",
  );
const MAIN = template("main.nf");
const FASTQC = template("modules/local/fastqc/main.nf");
const MULTIQC = template("modules/local/multiqc/main.nf");

const LEGACY = `process LEG {
    output:
    file('out.txt')

    script:
    "touch out.txt"
}
`;

const SCRIPT = `nextflow.enable.types = true

workflow {
    main:
    // tag comment
    items = channel.of('a', 'b')
    log.info 'hi'
    base = projectDir
    other = unknown.collect()
    n = 'text'
    n.contains('t')
}
`;

let catalogue: ScriptCatalogue;
let parse: (path: string, text: string) => ScriptSourceFile;

beforeAll(async () => {
  const pack = installedPacks[0];
  if (!pack) throw new Error("no pack");
  catalogue = (await pack.loadCatalogue()).script;
  const parser = await pack.loadParser();
  parse = (path, text) =>
    createSourceFile(path, text, parser) as ScriptSourceFile;
});

/** The offset inside the `nth` (0-based) occurrence of `word`, one character in. */
const inside = (text: string, word: string, nth = 0) => {
  let from = -1;
  for (let i = 0; i <= nth; i++) from = text.indexOf(word, from + 1);
  if (from < 0) throw new Error(`no ${word}`);
  return from + 1;
};

const hover = (text: string, word: string, nth = 0): HoverResult | null =>
  hoverAt(parse("main.nf", text), catalogue, inside(text, word, nth));

const titles = (r: HoverResult | null) => r?.entries.map((e) => e.title);

describe("F-317 hover resolver", () => {
  it("F-317 step 1 UX-43: `tag` in FASTQC's directives gives the directive's description and `tag(value: …)` signatures", () => {
    const r = hover(FASTQC, "tag id");
    expect(r?.entries).toHaveLength(1);
    const entry = r?.entries[0];
    expect(entry?.kind).toBe("directive");
    expect(entry?.title).toBe("tag");
    expect(entry?.description).toContain("`tag` directive");
    expect(entry?.signatures.some((s) => s.startsWith("tag("))).toBe(true);
    expect(FASTQC.slice(r?.start, r?.end)).toBe("tag");
  });

  it("F-317 step 2: `flatMap` and `collect` on the fastqc channel give the Channel operator entries", () => {
    const flat = hover(MAIN, "flatMap");
    expect(flat?.entries.every((e) => e.kind === "operator")).toBe(true);
    expect(titles(flat)?.[0]).toBe("Channel.flatMap");
    expect(MAIN.slice(flat?.start, flat?.end)).toBe("flatMap");
    // the receiver is `flatMap { … }`, which is a channel
    expect(titles(hover(MAIN, "collect"))).toEqual(["Channel.collect"]);
    expect(hover(MAIN, "collect")?.entries[0]?.signatures).toEqual([
      "collect() -> Value<Bag<E>>",
    ]);
  });

  it("F-317 step 2: `file` in a typed output is the function; `file` in a legacy output is the qualifier", () => {
    const typed = hover(MULTIQC, "file(");
    expect(typed?.entries.map((e) => e.kind)).toEqual(["function"]);
    const legacy = hover(LEGACY, "file(");
    expect(legacy?.entries.map((e) => e.kind)).toEqual(["qualifier"]);
  });

  it("F-317 step 2: `Path`, `Bag` in `Bag<Path>` and `Channel` give their type entries (`shim.` names shortened)", () => {
    const path = hover(MULTIQC, "Path");
    expect(titles(path)).toEqual(["Path"]);
    expect(path?.entries[0]?.kind).toBe("type");
    expect(MULTIQC.slice(path?.start, path?.end)).toBe("Path");
    const bag = hover(MULTIQC, "Bag");
    expect(titles(bag)).toEqual(["Bag"]);
    expect(MULTIQC.slice(bag?.start, bag?.end)).toBe("Bag");
    expect(titles(hover(MAIN, "Channel<Sample>"))).toEqual(["Channel"]);
  });

  it("F-317: `channel.of` is the factory; `log.info` the namespace member; `projectDir` the constant; `nextflow.enable.types` the feature flag", () => {
    expect(hover(SCRIPT, "of(")?.entries.map((e) => e.kind)).toEqual([
      "factory",
    ]);
    const info = hover(SCRIPT, "info");
    expect(info?.entries.map((e) => [e.kind, e.title])).toEqual([
      ["member", "log.info"],
    ]);
    expect(hover(SCRIPT, "projectDir")?.entries.map((e) => e.kind)).toEqual([
      "constant",
    ]);
    const flag = hover(SCRIPT, "nextflow.enable.types");
    expect(flag?.entries.map((e) => e.kind)).toEqual(["featureFlag"]);
    expect(flag?.entries[0]?.title).toBe("nextflow.enable.types");
  });

  it("F-317: a receiver of unknown type lists each matching entry with its owner, at most three", () => {
    const r = hover(SCRIPT, "collect");
    expect(r?.entries.length).toBeGreaterThan(1);
    expect(r?.entries.length).toBeLessThanOrEqual(3);
    expect(titles(r)).toContain("Channel.collect");
    expect(titles(r)).toContain("Iterable.collect");
    // a receiver of a known type gives that type's member only
    expect(titles(hover(SCRIPT, "contains"))).toEqual(["String.contains"]);
  });

  it("F-317: whitespace, comments, strings, local variables and keywords give null", () => {
    expect(
      hoverAt(parse("main.nf", SCRIPT), catalogue, SCRIPT.indexOf("\n\n") + 1),
    ).toBeNull();
    expect(hover(SCRIPT, "tag comment")).toBeNull();
    expect(hover(SCRIPT, "'hi'")).toBeNull();
    expect(hover(SCRIPT, "items")).toBeNull();
    expect(hover(SCRIPT, "workflow {")).toBeNull();
    expect(hover(MULTIQC, "process MULTIQC")).toBeNull();
    expect(hover(MULTIQC, "input:")).toBeNull();
  });

  it("F-317: an unparseable draft falls back to the word; an ambiguous word gives null", () => {
    const draft = "process X {\n    tag id\n    input: ((\n";
    const tag = lexicalHover(draft, catalogue, inside(draft, "tag"));
    expect(tag?.entries.map((e) => e.title)).toEqual(["tag"]);
    expect(draft.slice(tag?.start, tag?.end)).toBe("tag");
    const map = "x = y.map {";
    expect(lexicalHover(map, catalogue, inside(map, "map"))).toBeNull();
    const dotted = "x = channel.of(";
    expect(
      lexicalHover(dotted, catalogue, inside(dotted, "of"))?.entries[0]?.kind,
    ).toBe("factory");
    expect(lexicalHover(draft, catalogue, 0)).toBeNull();
  });

  it("F-317: a Bag, List or Set with no member of its own gets Iterable's, and a number literal is an Integer", () => {
    const bag = `nextflow.enable.types = true

process P {
    input:
    reports: Bag<Path>

    exec:
    reports.size()
}
`;
    expect(titles(hover(bag, "size"))).toEqual(["Iterable.size"]);
    const list = "x = [1].collect { it }\n";
    expect(titles(hover(list, "collect"))).toEqual(["Iterable.collect"]);
    const num = "x = 2.GB\n";
    expect(titles(hover(num, "GB"))).toEqual(["Integer.GB"]);
  });

  it("F-317: entries are unique by title, so Duration's members show once", () => {
    const r = hover("x = unknown.toDays()\n", "toDays");
    expect(titles(r)).toEqual(["Duration.toDays"]);
  });

  it("F-317: `eval` in a topic and `env` in an unnamed typed output are qualifiers; a call nested in a directive is a function", () => {
    const typed = `nextflow.enable.types = true

process P {
    publishDir file('out')
    input:
    x: String

    output:
    env('X')

    topic:
    tuple('a', eval('b')) >> 'versions'

    script:
    "true"
}
`;
    expect(hover(typed, "env(")?.entries.map((e) => e.kind)).toEqual([
      "qualifier",
    ]);
    expect(hover(typed, "eval")?.entries.map((e) => e.kind)).toEqual([
      "qualifier",
    ]);
    expect(hover(typed, "file(")?.entries.map((e) => e.kind)).toEqual([
      "function",
    ]);
  });

  it("F-317: the lexical fallback counts every kind of entry and every type", () => {
    const at = (text: string, word: string) =>
      lexicalHover(text, catalogue, inside(text, word));
    // `file` is a function and a qualifier; `collect` is on Channel and Iterable; `env` too
    expect(at("file('x'", "file")).toBeNull();
    expect(at("x.collect {", "collect")).toBeNull();
    expect(at("env 'X'", "env")).toBeNull();
    // `intValue` is only Float's
    expect(at("x.intValue(", "intValue")?.entries.map((e) => e.title)).toEqual([
      "Float.intValue",
    ]);
    expect(
      at("nextflow.enable.types =", "types")?.entries.map((e) => e.kind),
    ).toEqual(["featureFlag"]);
  });

  it("F-317: formatSignature prints parameters and a non-void result", () => {
    expect(
      formatSignature("cpus", {
        parameters: [{ name: "value", type: "Integer" }],
        returns: "void",
        varargs: false,
        deprecated: false,
      }),
    ).toBe("cpus(value: Integer)");
    expect(
      formatSignature("map", {
        parameters: [{ name: "closure", type: "shim.Path" }],
        returns: "Channel<R>",
        varargs: false,
        deprecated: false,
      }),
    ).toBe("map(closure: Path) -> Channel<R>");
  });
});
