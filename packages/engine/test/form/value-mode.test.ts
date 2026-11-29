import type { ScriptSourceFile, TypedProcess } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { processForm } from "../../src/form/read-process";
import {
  retypeOutput,
  stringHint,
  switchMode,
  valueSource,
} from "../../src/form/value-mode";
import { version } from "../edit/helpers";

const SOURCE = `nextflow.enable.types = true

process P {
    container 'quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0'
    tag "plain"
    label "\${x}.txt"
    cpus 2

    output:
    a: Path = file('*.html')
    b: Path = files('*.{html,zip}')
    c: Path = file(x)
    d: String = 'text'
    e: String = "\${x}.txt"

    topic:
    'hello' >> 'versions'
    eval('tool --version') >> 'tools'

    script:
    'x'
}
`;

const load = async () => {
  const state = await createEditState(version, [
    { path: "main.nf", text: SOURCE },
  ]);
  const file = state.model.file("main.nf");
  return processForm(
    file?.source as ScriptSourceFile,
    file?.declarations.get("P")?.declaration as TypedProcess,
    state.catalogue,
  );
};

describe("F-318 value modes", () => {
  it('F-318 UX-41: \'a.txt\' and "a.txt" read as string; "${x}.txt" reads as expression', async () => {
    const form = await load();
    const named = form.directives.flatMap((d) =>
      d.kind === "named" ? [d] : [],
    );
    expect(named.map((d) => [d.name, d.mode, d.args])).toEqual([
      [
        "container",
        "string",
        "quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0",
      ],
      ["tag", "string", "plain"],
      ["label", "expression", '"${x}.txt"'],
      ["cpus", "expression", "2"],
    ]);
    expect(form.outputs.map((o) => [o.mode, o.value])).toEqual([
      ["file", "*.html"],
      ["files", "*.{html,zip}"],
      ["expression", "file(x)"],
      ["string", "text"],
      ["expression", '"${x}.txt"'],
    ]);
    expect(
      form.topics.map((t) => (t.kind === "emit" ? [t.mode, t.value] : "code")),
    ).toEqual([
      ["string", "hello"],
      ["expression", "eval('tool --version')"],
    ]);
  });

  it("F-318 UX-41: valueSource writes single quotes and escapes it's\\", () => {
    expect(valueSource("string", "a.txt")).toBe("'a.txt'");
    expect(valueSource("string", "it's\\")).toBe("'it\\'s\\\\'");
    expect(valueSource("file", "*.html")).toBe("file('*.html')");
    expect(valueSource("files", "*.{html,zip}")).toBe("files('*.{html,zip}')");
    expect(valueSource("expression", "file(x)")).toBe("file(x)");
  });

  it("F-318 UX-41: switchMode keeps the text both ways", () => {
    expect(switchMode({ mode: "file", text: "*.html" }, "expression")).toEqual({
      mode: "expression",
      text: "file('*.html')",
    });
    expect(
      switchMode({ mode: "expression", text: "'*.html'" }, "string"),
    ).toEqual({ mode: "string", text: "*.html" });
    expect(
      switchMode({ mode: "expression", text: "file('a.txt')" }, "file"),
    ).toEqual({ mode: "file", text: "a.txt" });
    expect(switchMode({ mode: "expression", text: "x + y" }, "string")).toEqual(
      {
        mode: "string",
        text: "x + y",
      },
    );
    expect(switchMode({ mode: "file", text: "a" }, "files")).toEqual({
      mode: "files",
      text: "a",
    });
  });

  it("F-318 UX-41: stringHint flags $id and ${id}, not $ alone, and nothing in expression text", () => {
    expect(stringHint("a-$id.txt")).toMatch(/isn't replaced/);
    expect(stringHint("${id}.txt")).toMatch(/Switch to Expression/);
    expect(stringHint("cost $")).toBeNull();
    expect(stringHint("plain.txt")).toBeNull();
  });

  it("F-318 UX-41: an escape other than \\n \\r \\t \\\\ \\' keeps the text as written", () => {
    expect(
      switchMode({ mode: "expression", text: "'a\\qb'" }, "string"),
    ).toEqual({ mode: "string", text: "'a\\qb'" });
    expect(
      switchMode({ mode: "expression", text: "'it\\'s\\t'" }, "string"),
    ).toEqual({ mode: "string", text: "it's\t" });
  });

  it("F-318 AR-31: retypeOutput moves Path and Set<Path> with the files mode only", () => {
    expect(retypeOutput("Path", "file", "files")).toBe("Set<Path>");
    expect(retypeOutput("Set<Path>", "files", "file")).toBe("Path");
    expect(retypeOutput("Path", "file", "expression")).toBe("Path");
    expect(retypeOutput("String", "file", "files")).toBe("String");
  });
});
