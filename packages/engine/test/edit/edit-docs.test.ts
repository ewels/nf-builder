import {
  type DocsTarget,
  docTextProblem,
  type EditCommand,
  normaliseDocText,
} from "@nf-builder/lang-core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { docsView } from "../../src/docs-view/view";
import { applyCommand, commit, type EditState } from "../../src/edit/apply";
import { commandLabel } from "../../src/history/labels";
import { allFields, declarationsOf, fieldsOf } from "../docs-view/helpers";
import { accepted, refused, stateFor, texts } from "./helpers";

const editDocs = (target: DocsTarget, text: string): EditCommand => ({
  kind: "editDocs",
  target,
  text,
});

const edit = (state: EditState, target: DocsTarget, text: string) => {
  const result = accepted(state, editDocs(target, text));
  commit(state, result);
  return result;
};

const textOf = (state: EditState, target: DocsTarget): string | undefined =>
  allFields(docsView(state)).find(
    (f) => JSON.stringify(f.target) === JSON.stringify(target),
  )?.text;

/** The text without its doc comments, and without the line each one leaves. */
const outside = (text: string): string =>
  text.replace(/^[ \t]*\/\*\*[\s\S]*?\*\/\r?\n/gm, "");

const SCHEMA = `{
  "title": "Demo pipeline parameters",
  "type": "object",
  "$defs": {
    "io": {
      "title": "Input/output options",
      "type": "object",
      "properties": {
        "input": {
          "type": "string",
          "description": "The input",
          "hidden": true
        }
      }
    }
  },
  "allOf": [{ "$ref": "#/$defs/io" }]
}
`;

const INPUT = (field: "description" | "helpText"): DocsTarget => ({
  kind: "param",
  group: "io",
  name: "input",
  field,
});

const PROCESS = `nextflow.enable.types = true

/**
 * Old text.
 *
 * @param reads The reads
 * @return out The result
 * @deprecated soon
 */
process FASTQC {
    input:
    reads: Path

    output:
    out: Path = file('a')

    script:
    'x'
}
`;

const declarationTarget = (
  declaration: "process" | "workflow" | "function",
  name: string | null,
  field: Extract<DocsTarget, { kind: "declaration" }>["field"],
  path = "main.nf",
): DocsTarget => ({
  kind: "declaration",
  path,
  declaration,
  name,
  field,
});

const description = { kind: "description" } as const;
const param = (name: string) => ({ kind: "param", name }) as const;
const output = (name: string | null) => ({ kind: "return", name }) as const;

const ALL = `nextflow.enable.types = true

record Sample {
    id: String
}

/**
 * Flow.
 */
workflow SUB {
    take:
    reads: Channel<Path>

    main:
    x = reads

    emit:
    out: Channel<Path> = x
}

/**
 * Records and tuples.
 */
process P {
    input:
    record(
        id: String,
        f1: Path
    )
    tuple(t1: String, t2: Path)

    output:
    file('a.txt')

    script:
    'x'
}

def dbl(a: Integer, b: Integer = 2) -> Integer {
    return a * b
}
`;

const LEGACY = `process L {
    input:
    val a
    tuple val(meta), path(bam)

    output:
    path 'a.txt', emit: o1
    stdout

    script:
    'x'
}
`;

describe("F-726 editDocs: schema", () => {
  it("F-726 FI-45: a parameter's description changes only that JSON value", async () => {
    const state = await stateFor({ "nextflow_schema.json": SCHEMA });
    const text = 'New */ "text"\nsecond';
    edit(state, INPUT("description"), text);
    expect(texts(state)["nextflow_schema.json"]).toBe(
      SCHEMA.replace('"The input"', JSON.stringify(text)),
    );
    expect(textOf(state, INPUT("description"))).toBe(text);
    // the same text again is no change
    expect(
      accepted(state, editDocs(INPUT("description"), text)).patches,
    ).toEqual([]);
  });

  it("F-726 FI-45: help text is added after description, and empty text removes the key", async () => {
    const state = await stateFor({ "nextflow_schema.json": SCHEMA });
    edit(state, INPUT("helpText"), "Help");
    expect(texts(state)["nextflow_schema.json"]).toBe(
      SCHEMA.replace(
        '"The input",\n',
        '"The input",\n          "help_text": "Help",\n',
      ),
    );
    edit(state, INPUT("helpText"), "");
    expect(texts(state)["nextflow_schema.json"]).toBe(SCHEMA);
    edit(state, { kind: "schema", field: "description" }, "About");
    expect(texts(state)["nextflow_schema.json"]).toBe(
      SCHEMA.replace(
        'parameters",\n',
        'parameters",\n  "description": "About",\n',
      ),
    );
    edit(state, { kind: "group", key: "io", field: "description" }, "About io");
    expect(texts(state)["nextflow_schema.json"]).toContain(
      '"type": "object",\n      "description": "About io",\n      "properties"',
    );
  });
});

describe("F-726 editDocs: doc comments", () => {
  it("F-726 LA-51: a process description changes only the comment, and other tags stay", async () => {
    const state = await stateFor({ "main.nf": PROCESS });
    edit(
      state,
      declarationTarget("process", "FASTQC", description),
      "New text.\n\nSecond.  \n",
    );
    expect(texts(state)["main.nf"]).toBe(
      PROCESS.replace(" * Old text.", " * New text.\n *\n * Second."),
    );
    expect(
      accepted(
        state,
        editDocs(
          declarationTarget("process", "FASTQC", description),
          "New text.\n\nSecond.",
        ),
      ).patches,
    ).toEqual([]);
  });

  it("F-726 LA-51: the first description adds a comment above the declaration; clearing it removes the comment", async () => {
    const source = "// keep\ndef f(a) {\n    a\n}\n\nworkflow {\n    f(1)\n}\n";
    const state = await stateFor({ "main.nf": source });
    const entry = declarationTarget("workflow", null, description);
    edit(state, entry, "Entry.");
    expect(texts(state)["main.nf"]).toBe(
      source.replace("workflow {", "/**\n * Entry.\n */\nworkflow {"),
    );
    edit(state, entry, "");
    expect(texts(state)["main.nf"]).toBe(source);
    const fn = declarationTarget("function", "f", param("a"));
    edit(state, fn, "The a");
    expect(texts(state)["main.nf"]).toBe(
      source.replace("def f", "/**\n * @param a The a\n */\ndef f"),
    );
    expect(commandLabel(editDocs(fn, "x"))).toBe("Describe f");
    expect(commandLabel(editDocs(entry, "x"))).toBe(
      "Describe the entry workflow",
    );
  });

  it("F-726 LA-50: takes, emits, record fields, tuple components, a lone unnamed output and function params each round trip", async () => {
    const state = await stateFor({ "main.nf": ALL });
    const targets = [
      declarationTarget("workflow", "SUB", param("reads")),
      declarationTarget("workflow", "SUB", output("out")),
      declarationTarget("process", "P", param("id")),
      declarationTarget("process", "P", param("f1")),
      declarationTarget("process", "P", param("t1")),
      declarationTarget("process", "P", param("t2")),
      declarationTarget("process", "P", output(null)),
      declarationTarget("function", "dbl", param("a")),
      declarationTarget("function", "dbl", param("b")),
      declarationTarget("function", "dbl", output(null)),
    ];
    targets.forEach((target, i) => {
      edit(state, target, `Text  number ${i}`);
    });
    targets.forEach((target, i) => {
      expect(textOf(state, target), JSON.stringify(target)).toBe(
        `Text  number ${i}`,
      );
    });
    for (const target of targets) edit(state, target, "");
    for (const target of targets) expect(textOf(state, target)).toBe("");
    expect(outside(texts(state)["main.nf"] ?? "")).toBe(outside(ALL));
  });

  it("F-726 LA-51: a function keeps its unknown tags and empty tags", async () => {
    const source =
      "/**\n * Doubles.\n *\n * @param b\n * @throws Never\n * @see x\n */\ndef dbl(a, b) {\n    a\n}\n";
    const state = await stateFor({ "main.nf": source });
    edit(state, declarationTarget("function", "dbl", param("a")), "The a");
    expect(texts(state)["main.nf"]).toBe(
      source.replace(" * @param b\n", " * @param a The a\n * @param b\n"),
    );
  });

  it("F-726 LA-52: a legacy process works the same", async () => {
    const state = await stateFor({ "main.nf": LEGACY });
    const targets = [
      declarationTarget("process", "L", description),
      declarationTarget("process", "L", param("a")),
      declarationTarget("process", "L", param("meta")),
      declarationTarget("process", "L", param("bam")),
      declarationTarget("process", "L", output("o1")),
      declarationTarget("process", "L", output(null)),
    ];
    targets.forEach((target, i) => {
      edit(state, target, `T${i}`);
    });
    expect(texts(state)["main.nf"]).toBe(
      `/**
 * T0
 *
 * @param a T1
 * @param meta T2
 * @param bam T3
 * @return o1 T4
 * @return T5
 */
${LEGACY}`,
    );
    targets.forEach((target, i) => {
      expect(textOf(state, target)).toBe(`T${i}`);
    });
  });

  it('F-726 UX-83: "*/", a line starting with @ and "Inputs:" are refused with the reason', async () => {
    const state = await stateFor({ "main.nf": PROCESS });
    const target = declarationTarget("process", "FASTQC", description);
    for (const [text, why] of [
      ["a */ b", "*/"],
      ["a\r@b", "start with @"],
      ["x\n  Inputs: y", "Inputs:"],
    ] as const) {
      const r = refused(state, editDocs(target, text));
      expect(r.code).toBe("invalid");
      expect(r.message).toContain(why);
    }
    const tag = refused(
      state,
      editDocs(declarationTarget("process", "FASTQC", param("reads")), "a */"),
    );
    expect(tag.code).toBe("invalid");
    // an unnamed @return that starts with an output's name would describe that output instead
    const two = await stateFor({ "main.nf": LEGACY });
    const r = refused(
      two,
      editDocs(declarationTarget("process", "L", output(null)), "o1 is it"),
    );
    expect(r.code).toBe("invalid");
    expect(r.message).toContain("o1");
  });

  it("F-726 AR-21: a target that is gone is refused as not-found, and a registry module as read-only", async () => {
    const state = await stateFor({
      "main.nf": PROCESS,
      "nextflow_schema.json": SCHEMA,
      "modules/nf-core/tool/main.nf": PROCESS,
      "modules/nf-core/tool/meta.yml": "name: tool\n",
      "twice.nf": "def f(a) {\n    a\n}\n\ndef f(a, b) {\n    a\n}\n",
    });
    for (const target of [
      declarationTarget("process", "NOPE", description),
      declarationTarget("process", "FASTQC", description, "gone.nf"),
      declarationTarget("process", "FASTQC", param("nope")),
      { kind: "group", key: "nope", field: "title" },
      { kind: "param", group: null, name: "input", field: "description" },
    ] satisfies DocsTarget[])
      expect(refused(state, editDocs(target, "x")).code).toBe("not-found");
    expect(
      refused(
        state,
        editDocs(
          declarationTarget(
            "process",
            "FASTQC",
            description,
            "modules/nf-core/tool/main.nf",
          ),
          "x",
        ),
      ).code,
    ).toBe("registry-read-only");
    expect(
      refused(
        state,
        editDocs(
          declarationTarget("function", "f", description, "twice.nf"),
          "x",
        ),
      ).message,
    ).toBe(
      "Two declarations here are called f, so this can only be edited in code.",
    );
    const bad = await stateFor({ "nextflow_schema.json": "{ nope" });
    expect(refused(bad, editDocs(INPUT("description"), "x")).code).toBe(
      "does-not-parse",
    );
  });

  it("F-726 UX-83: a script that doesn't parse just now is not reported as gone", async () => {
    const state = await stateFor({ "main.nf": "process FASTQC {\n" });
    const r = refused(
      state,
      editDocs(declarationTarget("process", "FASTQC", description), "x"),
    );
    expect(r.code).toBe("does-not-parse");
  });

  it("F-726 FI-45: CRLF files keep CRLF", async () => {
    const crlf = (text: string) => text.replace(/\n/g, "\r\n");
    const state = await stateFor({
      "main.nf": crlf(PROCESS),
      "nextflow_schema.json": crlf(SCHEMA),
      "other.nf": crlf("workflow {\n}\n"),
    });
    edit(
      state,
      declarationTarget("process", "FASTQC", description),
      "One\nTwo",
    );
    edit(
      state,
      declarationTarget("workflow", null, description, "other.nf"),
      "A\nB",
    );
    edit(state, INPUT("helpText"), "Help");
    for (const text of Object.values(texts(state)))
      expect(text.replace(/\r\n/g, "")).not.toContain("\n");
    expect(texts(state)["other.nf"]).toBe(
      crlf("/**\n * A\n * B\n */\nworkflow {\n}\n"),
    );
  });

  it("F-726 LA-50: an accepted text reads back as normalised, and nothing outside the comment changes", async () => {
    // every declaration has an unknown tag, which has to stay
    const files = {
      "main.nf": ALL.replace(" * Flow.", " * Flow.\n * @see sub")
        .replace(" * Records and tuples.", " * Records and tuples.\n * @see p")
        .replace("def dbl", "/**\n * @see dbl\n */\ndef dbl"),
      "legacy.nf": `/**\n * @see legacy\n */\n${LEGACY}`,
    };
    const unknown = ["@see sub", "@see p", "@see dbl", "@see legacy"];
    const base = await stateFor(files);
    const targets = declarationsOf(docsView(base))
      .flatMap(fieldsOf)
      .map((f) => f.target);
    const others = (state: EditState, target: DocsTarget) =>
      allFields(docsView(state))
        .filter((f) => JSON.stringify(f.target) !== JSON.stringify(target))
        .map((f) => [JSON.stringify(f.target), f.text]);
    const piece = fc.constantFrom(
      ..."abT *@/\\-:`#{}$'\"_.",
      "\n",
      "\r\n",
      " ",
      "Inputs:",
      "@param x",
      "\\u",
      "é",
    );
    const anyText = fc.oneof(
      fc.string(),
      fc.array(piece, { maxLength: 20 }).map((p) => p.join("")),
    );
    fc.assert(
      fc.property(fc.constantFrom(...targets), anyText, (target, text) => {
        if (target.kind !== "declaration") return;
        const kind =
          target.field.kind === "description" ? "description" : "tag";
        const wanted = normaliseDocText(text, kind);
        fc.pre(docTextProblem(wanted, kind === "description") === null);
        const state = { ...base, model: base.model.fork() };
        const result = applyCommand(state, editDocs(target, text));
        if (!result.ok) {
          // the one text a doc comment can't hold: an unnamed @return that names another output
          expect(result.message).toContain("would describe the output");
          return;
        }
        commit(state, result);
        expect(textOf(state, target)).toBe(wanted);
        const written = Object.values(texts(state)).join("");
        for (const tag of unknown) expect(written).toContain(tag);
        const before = others(base, target);
        const after = others(state, target);
        // an unnamed @return also documents a named output that has no tag (ADR 0072)
        const mirrored = (i: number) =>
          target.field.kind === "return" &&
          target.field.name === null &&
          before[i]?.[1] === "" &&
          after[i]?.[1] === wanted;
        expect(after).toEqual(
          before.map((b, i) => (mirrored(i) ? after[i] : b)),
        );
        for (const [path, before] of Object.entries(files))
          expect(outside(texts(state)[path] ?? "")).toBe(outside(before));
      }),
      { numRuns: 400 },
    );
  }, 120_000);
});
