// F-726, LA-51: no edit drops text of a doc comment that the user didn't edit.
import type {
  DocsTarget,
  EditCommand,
  ScriptSourceFile,
  TypedProcess,
  TypedProcessForm,
} from "@nf-builder/lang-core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { docsView } from "../../src/docs-view/view";
import { applyCommand, type EditState } from "../../src/edit/apply";
import { processForm } from "../../src/form/read-process";
import { declarationsOf, fieldsOf } from "../docs-view/helpers";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const UNPLACED =
  "This comment has text nf-builder can't place, so edit it in code. Nothing was changed.";

const PROCESS = `nextflow.enable.types = true

process P {
    input:
    a: Path
    b: Path
    tuple(t: String, u: Path)

    output:
    out: Path = file('a')
    log: Path = file('b')

    script:
    'x'
}
`;

const LEGACY = `process L {
    input:
    val a
    val b

    output:
    path 'a.txt', emit: out
    stdout

    script:
    'x'
}
`;

const FUNCTION = `def f(a, b) {
    a
}
`;

type Field = Extract<DocsTarget, { kind: "declaration" }>["field"];

const comment = (lines: readonly string[]): string =>
  `/**\n${lines.map((l) => (l === "" ? " *" : ` * ${l}`)).join("\n")}\n */\n`;

/** `source` with the comment above its declaration. */
const commented = (lines: readonly string[], source = PROCESS): string =>
  source.replace(/^(process|def) /m, (m) => `${comment(lines)}${m}`);

const target = (field: Field, name = "P"): DocsTarget => ({
  kind: "declaration",
  path: "main.nf",
  declaration: name === "f" ? "function" : "process",
  name,
  field,
});

const editDocs = (t: DocsTarget, text: string): EditCommand => ({
  kind: "editDocs",
  target: t,
  text,
});

const description = { kind: "description" } as const;
const param = (name: string) => ({ kind: "param", name }) as const;
const output = (name: string | null) => ({ kind: "return", name }) as const;

/** The file after one accepted edit of the comment over `source`. */
async function after(
  lines: readonly string[],
  field: Field,
  text: string,
  source = PROCESS,
  name = "P",
): Promise<string> {
  const state = await stateFor({ "main.nf": commented(lines, source) });
  commit(state, accepted(state, editDocs(target(field, name), text)));
  return texts(state)["main.nf"] ?? "";
}

describe("F-726 editDocs: text nf-docs can't place", () => {
  it.each([
    [
      "text on the section line",
      ["Input: FASTQ files, paired", "Output: a sorted BAM"],
    ],
    ["* bullets", ["Inputs:", "* a: the reads", "* b: the index"]],
    ["text lines in a section", ["Outputs:", "a sorted BAM", "and its index"]],
    ["a second tag's text", ["@return out A", "@returns out B"]],
    ["a second param's text", ["@param a A", "@param a B"]],
  ])("F-726 LA-51: a description edit keeps %s", async (_, rest) => {
    const lines = ["Align reads.", "", ...rest];
    expect(await after(lines, description, "Aligns.")).toBe(
      commented(["Aligns.", "", ...rest]),
    );
  });

  it("F-726 LA-51: one entry's lines are replaced, a missing tag is one added line, and the first description is inserted", async () => {
    const lines = [
      "Align.",
      "",
      "Input: reads",
      "@param a The a",
      "  and more",
      "@see x",
    ];
    expect(await after(lines, param("a"), "New")).toBe(
      commented(["Align.", "", "Input: reads", "@param a New", "@see x"]),
    );
    expect(await after(lines, param("b"), "The b")).toBe(
      commented([
        "Align.",
        "",
        "Input: reads",
        "@param a The a",
        "  and more",
        "@param b The b",
        "@see x",
      ]),
    );
    expect(await after(lines, param("a"), "")).toBe(
      commented(["Align.", "", "Input: reads", "@see x"]),
    );
    expect(await after(lines, output("out"), "O")).toBe(
      commented([...lines, "@return out O"]),
    );
    expect(await after(["Input: reads"], description, "One.\n\nTwo.")).toBe(
      commented(["One.", "", "Two.", "", "Input: reads"]),
    );
    expect(await after(["Inputs:", "* b: B", "- a: A"], param("a"), "")).toBe(
      commented(["Inputs:", "* b: B"]),
    );
    expect(
      await after(["Inputs:", "- a: A", "Output: x"], param("a"), "N"),
    ).toBe(commented(["Inputs:", "- a: N", "Output: x"]));
  });

  it("F-726 LA-51: a one-line comment and CRLF endings keep their bytes", async () => {
    const state = await stateFor({
      "main.nf": PROCESS.replace(
        "process",
        "/** Inputs: reads */\nprocess",
      ).replace(/\n/g, "\r\n"),
    });
    commit(state, accepted(state, editDocs(target(description), "New.")));
    commit(state, accepted(state, editDocs(target(param("a")), "A")));
    expect(texts(state)["main.nf"]).toBe(
      commented(["New.", "", "Inputs: reads", "@param a A"]).replace(
        /\n/g,
        "\r\n",
      ),
    );
  });

  it("F-726 LA-51: an edit that would reveal or lose other text is refused", async () => {
    const state = await stateFor({
      "main.nf": commented(["@return out A", "@returns out B"]),
    });
    const r = refused(state, editDocs(target(output("out")), ""));
    expect(r.code).toBe("invalid");
    expect(r.message).toBe(UNPLACED);
    // the unnamed @return is also what an untagged named output shows
    const shared = await stateFor({
      "main.nf": commented(["Input: x", "@return Done"], LEGACY),
    });
    expect(
      refused(shared, editDocs(target(output(null), "L"), "Other")).message,
    ).toBe(UNPLACED);
  });

  it("F-726 LA-51: a field that can't be placed is locked with that reason", async () => {
    const source = PROCESS.replace("b: Path", "é: Path");
    const state = await stateFor({
      "main.nf": commented(["Text.", "", "Input: x"], source),
    });
    const [d] = declarationsOf(docsView(state));
    expect(d?.description.locked).toBeNull();
    expect(d?.inputs[0]?.field?.locked).toBeNull();
    expect(d?.inputs[1]?.field?.locked).toBe(UNPLACED);
  });

  it("F-726 LA-51: a lone word after @return survives a rewrite when every named output has its own tag", async () => {
    const lines = [
      "Text.",
      "",
      "@return out O",
      "@return log L",
      "@return Done",
    ];
    expect(await after(lines, description, "New.")).toBe(
      commented(["New.", ...lines.slice(1)]),
    );
  });

  it("F-726 LA-51: the tag of a legacy output kept as code survives a rewrite", async () => {
    const source = LEGACY.replace("    stdout", "    other x, emit: log");
    const lines = ["Text.", "", "@return log The log"];
    expect(await after(lines, description, "New.", source, "L")).toBe(
      commented(["New.", ...lines.slice(1)], source),
    );
  });

  it("F-726 LA-50: a function's @return field reads the same after a description edit", async () => {
    const lines = ["Doubles.", "", "@return log L", "@return one", "two"];
    const state = await stateFor({ "main.nf": commented(lines, FUNCTION) });
    const returns = () => docsView(state).functions[0]?.outputs[0]?.field?.text;
    expect(returns()).toBe("one two");
    commit(
      state,
      accepted(state, editDocs(target(description, "f"), "Twice.")),
    );
    expect(returns()).toBe("one two");
  });

  it("F-726 LA-50: functions keep unread text too", async () => {
    const lines = ["Doubles.", "", "Input: a number"];
    expect(await after(lines, param("a"), "A", FUNCTION, "f")).toBe(
      commented([...lines, "@param a A"], FUNCTION),
    );
  });
});

describe("F-726 the Configure form: text nf-docs can't place", () => {
  const formOf = (state: EditState): TypedProcessForm => {
    const model = state.model.file("main.nf");
    return processForm(
      model?.source as ScriptSourceFile,
      model?.declarations.get("P")?.declaration as TypedProcess,
      state.catalogue,
    );
  };
  const update = (form: TypedProcessForm): EditCommand => ({
    kind: "updateDeclaration",
    path: "main.nf",
    name: "P",
    form,
  });
  const lines = ["Align.", "", "Input: reads", "@param a A", "@param b B"];

  it("F-726 LA-51: a description change keeps the unread lines", async () => {
    const state = await stateFor({ "main.nf": commented(lines) });
    const form = formOf(state);
    commit(
      state,
      accepted(
        state,
        update({
          ...form,
          description: "Aligns.",
          inputs: form.inputs.map((row) =>
            row.kind === "named" && row.name === "b"
              ? { ...row, description: "New b" }
              : row,
          ),
        }),
      ),
    );
    expect(texts(state)["main.nf"]).toContain(
      comment(["Aligns.", "", "Input: reads", "@param a A", "@param b New b"]),
    );
  });

  it("F-726 LA-51: a CRLF file keeps its endings", async () => {
    const crlf = (text: string) => text.replace(/\n/g, "\r\n");
    const state = await stateFor({ "main.nf": crlf(commented(lines)) });
    const form = formOf(state);
    commit(
      state,
      accepted(state, update({ ...form, description: "One.\nTwo." })),
    );
    expect(texts(state)["main.nf"]).toBe(
      crlf(commented(["One.", "Two.", ...lines.slice(1)])),
    );
  });

  it("F-726 LA-52: renames that can't follow in place are refused, and removing every tag keeps the text", async () => {
    const state = await stateFor({ "main.nf": commented(lines) });
    const form = formOf(state);
    const swapped = {
      ...form,
      inputs: form.inputs.map((row) =>
        row.kind === "named"
          ? { ...row, name: row.name === "a" ? "b" : "a" }
          : row,
      ),
    };
    const r = refused(state, update(swapped));
    expect(r.code).toBe("invalid");
    expect(r.message).toBe(UNPLACED);
    const fewer = {
      ...form,
      inputs: form.inputs.filter((row) => row.kind !== "named"),
    };
    commit(state, accepted(state, update(fewer)));
    expect(texts(state)["main.nf"]).toContain(
      "/**\n * Align.\n *\n * Input: reads\n */\n",
    );
  });
});

describe("F-726 editDocs: property", () => {
  const PIECES = [
    "#",
    "@param a #",
    "@param b #",
    "@param t #",
    "@param zz #",
    "@return out #",
    "@returns out #",
    "@return log #",
    "@return #",
    "@see #",
    "Input: #",
    "Output: #",
    "Inputs:",
    "Outputs:",
    "- a: #",
    "- b: #",
    "- out: #",
    "- zz: #",
    "* a: #",
    "  #",
    "",
  ];
  const isReturn = (t: DocsTarget, named: boolean): boolean =>
    t.kind === "declaration" &&
    t.field.kind === "return" &&
    (t.field.name !== null) === named;
  const words = (text: string): string[] => text.match(/\bw\d+\b/g) ?? [];

  it("F-726 LA-51: after an accepted edit of one field, every other word of the comment and every other field stay", async () => {
    let edits = 0;
    let kept = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          [PROCESS, "P"] as const,
          [LEGACY, "L"] as const,
          [FUNCTION, "f"] as const,
        ),
        fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 9 }),
        fc.nat(),
        fc.constantFrom("new text", "new", ""),
        async ([source, name], pieces, pick, text) => {
          const lines = pieces.map((p, i) => p.replace("#", `w${i}`));
          const state = await stateFor({
            "main.nf": commented(lines, source),
          });
          const fieldsNow = () => {
            const d = declarationsOf(docsView(state)).find(
              (i) => i.name === name,
            );
            if (!d) throw new Error("no declaration");
            return fieldsOf(d);
          };
          const before = fieldsNow();
          const open = before.filter((f) => f.locked === null);
          const field = open[pick % open.length];
          if (!field) return;
          const result = applyCommand(state, editDocs(field.target, text));
          if (!result.ok) {
            expect(result.code).toBe("invalid");
            return;
          }
          commit(state, result);
          edits += 1;
          const written = texts(state)["main.nf"] ?? "";
          const now = written.slice(0, written.indexOf("*/") + 2);
          const own = new Set(words(field.text));
          for (const word of words(lines.join("\n")))
            if (!own.has(word)) {
              expect(words(now), `${now}\n${lines}`).toContain(word);
              kept += 1;
            }
          const key = JSON.stringify(field.target);
          for (const f of fieldsNow()) {
            const was = before.find(
              (b) => JSON.stringify(b.target) === JSON.stringify(f.target),
            );
            // a cleared return field may then show another @return line, which the checks above have kept
            if (
              text === "" &&
              JSON.stringify(f.target) === key &&
              field.target.kind === "declaration" &&
              field.target.field.kind === "return"
            )
              continue;
            // an unnamed @return also documents a named output that has no tag (ADR 0072)
            if (
              was?.text === "" &&
              f.text === text &&
              isReturn(field.target, false) &&
              isReturn(f.target, true)
            )
              continue;
            expect(f.text, `${now}\n${lines}`).toBe(
              JSON.stringify(f.target) === key ? text : was?.text,
            );
          }
        },
      ),
      { numRuns: Number(process.env.DOC_RUNS ?? 600) },
    );
    expect(edits).toBeGreaterThan(200);
    expect(kept).toBeGreaterThan(200);
  }, 600_000);
});
