import type { OutlineItem } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FileDetailsView,
  isScriptPath,
  ProblemNote,
} from "../src/details/file-details";
import { MetroFileDetailsView } from "../src/metro/metro-details";

const item = (kind: never, name: string, line: number) => ({
  kind,
  name,
  detail: "",
  line,
  range: { start: 0, end: 1 },
  at: null,
});

describe("F-605 file details", () => {
  it("F-605 FI-31: a .nf file with no workflow lists its declarations with kind, name and line", () => {
    const html = renderToStaticMarkup(
      <FileDetailsView
        path="lib/samples.nf"
        language="Nextflow"
        outline={{
          status: "ready",
          items: [
            item("enum" as never, "Kind", 3),
            item("record" as never, "Sample", 8),
            item("function" as never, "greet", 13),
          ],
        }}
      />,
    );
    expect(html).toContain("<h3>Declarations</h3>");
    const rows = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) =>
      (m[1] ?? "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    );
    expect(rows).toEqual([
      "enum Kind line 3",
      "record Sample line 8",
      "function greet line 13",
    ]);
  });

  it("F-605 FI-31 ADR-0056: read-only outline rows are plain text, not buttons", () => {
    const html = renderToStaticMarkup(
      <FileDetailsView
        path="lib/samples.nf"
        language="Nextflow"
        readOnly
        outline={{
          status: "ready",
          items: [item("enum" as never, "Kind", 3)],
        }}
      />,
    );
    expect(html).not.toContain("<button");
    expect(html).toContain("enum");
    expect(html).toContain("Kind");
    expect(html).toContain("line 3");
  });

  it("F-323 FI-31: record, function and include rows have an Edit button that opens the popup at their address; read-only renders none", () => {
    const at = (name: string) =>
      ({ kind: "declaration", path: "lib/samples.nf", name }) as const;
    const items: OutlineItem[] = [
      { ...item("record" as never, "Sample", 8), at: at("Sample") },
      { ...item("function" as never, "greet", 13), at: at("greet") },
      {
        ...item("include" as never, "a", 1),
        at: { kind: "include", path: "lib/samples.nf", index: 0 },
      },
      item("enum" as never, "Kind", 3),
    ];
    const html = renderToStaticMarkup(
      <FileDetailsView
        path="lib/samples.nf"
        language="Nextflow"
        outline={{ status: "ready", items }}
      />,
    );
    const edits = [
      ...html.matchAll(/<button[^>]*data-action="edit-declaration"[^>]*>/g),
    ].map((m) => /aria-label="([^"]*)"/.exec(m[0])?.[1]);
    expect(edits).toEqual([
      "Edit record Sample",
      "Edit function greet",
      "Edit include a",
    ]);
    const readOnly = renderToStaticMarkup(
      <FileDetailsView
        path="lib/samples.nf"
        language="Nextflow"
        readOnly
        outline={{ status: "ready", items }}
      />,
    );
    expect(readOnly).not.toContain("edit-declaration");
  });

  it("F-605 FI-31 AR-01: only a lower-case .nf is a script", () => {
    expect(isScriptPath("main.nf")).toBe(true);
    expect(isScriptPath("main.NF")).toBe(false);
    expect(isScriptPath("nextflow.config")).toBe(false);
  });

  it("F-605 FI-32: another file shows its path and language name", () => {
    const html = renderToStaticMarkup(
      <FileDetailsView path="conf/params.yml" language="YAML" outline={null} />,
    );
    expect(html).toContain("conf/params.yml");
    expect(html).toContain("YAML");
    expect(html).not.toContain("Declarations");
  });
});

describe("F-716 meta.yml file details", () => {
  it("F-716 step 2 FI-20: a meta.yml shows 'Module spec (YAML)' and '1 problem: <message>'; with none, no note", () => {
    const one = renderToStaticMarkup(
      <FileDetailsView
        path="modules/local/x/meta.yml"
        language="YAML"
        kindLabel="Module spec (YAML)"
        outline={null}
        extra={<ProblemNote messages={["output count has no description"]} />}
      />,
    );
    expect(one).toContain("Module spec (YAML)");
    expect(one).not.toContain(">YAML<");
    expect(one).toContain("1 problem: output count has no description");
    const many = renderToStaticMarkup(
      <ProblemNote messages={["a", "b", "c"]} />,
    );
    expect(many).toContain("3 problems");
    expect(renderToStaticMarkup(<ProblemNote messages={[]} />)).toBe("");
  });
});

describe("F-716 metro map file details", () => {
  const view = (
    state: "drawn" | "edited" | "unmarked",
    readOnly = false,
  ): string =>
    renderToStaticMarkup(
      <FileDetailsView
        path="assets/metro_map.mmd"
        language="Mermaid"
        kindLabel="Metro map (nf-metro)"
        outline={null}
        extra={
          <MetroFileDetailsView
            state={state}
            readOnly={readOnly}
            onRegenerate={noop}
          />
        }
      />,
    );
  const noop = () => undefined;

  it("F-716 step 4 FI-55: assets/metro_map.mmd shows 'Metro map (nf-metro)', where it comes from, Regenerate… and About nf-metro; read-only has no Regenerate…", () => {
    const drawn = view("drawn");
    expect(drawn).toContain("Metro map (nf-metro)");
    expect(drawn).toContain(
      "Drawn from the entry workflow by nf-metro. Each line runs to a final step.",
    );
    expect(drawn).toContain("Regenerate…");
    expect(drawn).toMatch(
      /<a[^>]*href="https:\/\/github.com\/seqeralabs\/nf-metro"[^>]*target="_blank"[^>]*>About nf-metro<\/a>/,
    );
    expect(view("edited")).toContain(
      "Edited by hand, so it no longer follows the canvas.",
    );
    expect(view("unmarked")).toContain(
      "Not made by nf-builder, so it isn&#x27;t redrawn.",
    );
    const readOnly = view("drawn", true);
    expect(readOnly).not.toContain("Regenerate…");
    expect(readOnly).toContain("About nf-metro");
  });
});
