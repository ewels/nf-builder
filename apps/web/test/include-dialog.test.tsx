import type { IncludeCandidate } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IncludeDialog } from "../src/palette/include-dialog";

const candidates: IncludeCandidate[] = [
  { path: "lib.nf", name: "shout", kind: "function" },
  { path: "modules/local/say/main.nf", name: "SAY", kind: "process" },
];
const html = (kind: "include" | "pipeline", list = candidates) =>
  renderToStaticMarkup(
    <IncludeDialog
      pick={{
        item: { key: "include", label: "Include" },
        kind,
        candidates: list,
        at: null,
      }}
    />,
  );

describe("F-314 include dialog", () => {
  it("F-314 QA-11: the picker is a labelled listbox of what the worker found, with Cancel and a confirming button", () => {
    const out = html("include");
    expect(out).toContain("<dialog");
    expect(out).toMatch(/<h2 id="[^"]+">Include<\/h2>/);
    const titleId = /<h2 id="([^"]+)"/.exec(out)?.[1];
    const noteId = /<p id="([^"]+)"/.exec(out)?.[1];
    const listbox = /<div[^>]*role="listbox"[^>]*>/.exec(out)?.[0] ?? "";
    expect(listbox).toContain("--rows:3");
    expect(out.match(/role="option"/g)).toHaveLength(2);
    // the title names the list; the instructions describe it
    expect(listbox).toContain(`aria-labelledby="${titleId}"`);
    expect(listbox).toContain(`aria-describedby="${noteId}"`);
    expect(out).toContain("shout (function) from lib.nf");
    expect(out).toContain("SAY (process) from modules/local/say/main.nf");
    expect(out).toContain("Cancel");
  });

  it("F-314: the pipeline picker lists scripts by path and says the pipeline is called", () => {
    const out = html("pipeline", [
      { path: "pipelines/greet/main.nf", name: "workflow", kind: "pipeline" },
    ]);
    expect(out).toContain("Include pipeline");
    expect(out).toContain(">pipelines/greet/main.nf<");
    expect(out).toContain("It is called from this workflow.");
  });
});
