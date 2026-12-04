import { join } from "node:path";
import type { FormAddress, LanguagePack } from "@nf-builder/lang-core";
import { beforeAll, describe, expect, it } from "vitest";
import { createDiagnoser } from "../../src/diagnostics/diagnose";
import { type DraftLints, draftLints } from "../../src/diagnostics/draft";
import { loadLints } from "../../src/diagnostics/lints";
import { createEditState, type EditState } from "../../src/edit/apply";
import { formAt } from "../../src/form/read-form";
import { installedPacks } from "../../src/packs";
import { createProjector } from "../../src/projection/project";
import { readTree } from "../model/read-tree";

const pack = installedPacks[0] as LanguagePack;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";
const AT: FormAddress = { kind: "declaration", path: MODULE, name: "GREET" };

type Files = { path: string; text: string }[];
const start = (): Files => readTree(join(cases, "f303-configure-start"));

/** Draft lints of `text` for GREET (or `at`) in `files`; `name` is the name the text gives. */
async function draft(
  text: (original: string) => string,
  options: { files?: Files; at?: FormAddress; name?: string } = {},
): Promise<{ lints: DraftLints; original: string; state: EditState }> {
  const state = await createEditState(pack.version, options.files ?? start());
  const at = options.at ?? AT;
  const found = formAt(state, at);
  if ("code" in found) throw new Error(found.message);
  const original = found.source.text;
  const catalogue = await pack.loadCatalogue();
  const lints = await loadLints(pack.version);
  const baseline = createDiagnoser({
    model: state.model,
    projector: createProjector(state.model, state.catalogue, {
      legacyOperators: pack.legacyOperators,
    }),
    catalogue,
    lints,
  });
  return {
    original,
    state,
    lints: draftLints({
      state,
      catalogue,
      lints,
      registry: [],
      legacyOperators: pack.legacyOperators,
      baseline,
      at,
      name: options.name ?? (at.kind === "declaration" ? at.name : ""),
      text: text(original),
    }),
  };
}

describe("F-321 draftLints", () => {
  let again: Awaited<ReturnType<typeof draft>>;
  beforeAll(async () => {
    again = await draft((t) => t);
  });

  it("F-321 step 1 UX-43: an unknown name in the script is one undefined-name diagnostic on the draft's own line and column", async () => {
    const { lints, original } = await draft((t) =>
      t.replace("${name}", "${nam}"),
    );
    const found = lints.draft.filter((d) => d.code === "undefined-name");
    expect(found).toHaveLength(1);
    const [d] = found;
    const lines = original.replace("${name}", "${nam}").split("\n");
    const lineIndex = lines.findIndex((l) => l.includes("${nam}"));
    expect(d?.range.line).toBe(lineIndex + 1);
    expect(d?.range.column).toBe(
      (lines[lineIndex] as string).indexOf("nam") + 1,
    );
    expect(lints.refused).toBeNull();
  });

  it("F-321 step 2 UX-43: an input type change makes the call a type-mismatch in main.nf line 6", async () => {
    const { lints } = await draft((t) =>
      t.replace("name: String", "name: Integer"),
    );
    expect(lints.calls).toContainEqual(
      expect.objectContaining({
        path: "main.nf",
        line: 6,
        code: "type-mismatch",
      }),
    );
  });

  it("F-321 step 2 UX-43: renaming the input leaves a null argument on the same call", async () => {
    const { lints } = await draft((t) => t.replaceAll("name", "who"));
    expect(lints.calls).toContainEqual(
      expect.objectContaining({
        path: "main.nf",
        line: 6,
        code: "null-argument",
      }),
    );
  });

  it("F-321 step 2 ADR-0069: a pipe-fed caller with an input change is refused as ReplaceDeclaration refuses it", async () => {
    const files = start().map((f) =>
      f.path === "main.nf"
        ? {
            ...f,
            text: f.text.replace(
              "greet = GREET('world')",
              "greet = channel.of('world') | GREET",
            ),
          }
        : f,
    );
    const { lints } = await draft(
      (t) => t.replace("name: String\n", "name: String\n    more: String\n"),
      {
        files,
      },
    );
    expect(lints.refused).toMatch(/pipe/);
    expect(lints.calls).toEqual([]);
    expect(lints.draft).toEqual([]);
  });

  it("F-321 UX-43: a problem a call already had is not blamed on the draft; other declarations' problems are not in draft", async () => {
    const files = start().map((f) =>
      f.path === "main.nf"
        ? { ...f, text: f.text.replace("GREET('world')", "GREET(1)") }
        : f.path === MODULE
          ? {
              ...f,
              text: `${f.text}\nprocess OTHER {\n    script:\n    "\${nope}"\n}\n`,
            }
          : f,
    );
    const { lints } = await draft((t) => t, { files });
    expect(lints.calls).toEqual([]);
    // an unchanged draft; and with a harmless change the old problem still isn't new
    const changed = await draft(
      (t) => t.replace("Writes a greeting.", "Says hello."),
      { files },
    );
    expect(changed.lints.calls).toEqual([]);
    expect(changed.lints.draft.map((d) => d.message).join()).not.toContain(
      "nope",
    );
  });

  it("F-321 UX-43 ADR-0082: a rename-only draft reports no pre-existing call problems", async () => {
    const files = start().map((f) =>
      f.path === "main.nf"
        ? { ...f, text: f.text.replace("GREET('world')", "GREET('a', 'b')") }
        : f,
    );
    const { lints } = await draft(
      (t) => t.replace("process GREET", "process HELLO"),
      { files, name: "HELLO" },
    );
    expect(lints.refused).toBeNull();
    expect(lints.calls).toEqual([]);
  });

  it("F-321 step 3: the original text gives empty draft and calls", () => {
    expect(again.lints).toEqual({ draft: [], calls: [], refused: null });
  });

  it("F-321 UX-43: a draft renaming the process still checks the call sites", async () => {
    const { lints } = await draft(
      (t) =>
        t
          .replace("process GREET", "process HELLO")
          .replace("name: String", "name: Integer"),
      { name: "HELLO" },
    );
    expect(lints.refused).toBeNull();
    expect(lints.calls).toContainEqual(
      expect.objectContaining({
        path: "main.nf",
        line: 6,
        code: "type-mismatch",
      }),
    );
  });

  it("F-321 AR-30: the live model is left as it was", async () => {
    const { state } = await draft((t) =>
      t.replace("name: String", "name: Integer"),
    );
    const text = state.model.file("main.nf")?.source.text;
    expect(text).toBe(start().find((f) => f.path === "main.nf")?.text);
    expect(state.model.file(MODULE)?.source.text).toContain("name: String");
  });
});

describe("F-321 F-323 draftLints for functions, records and includes", () => {
  const files = (): Files => readTree(join(cases, "f323-forms-start"));
  const LIB = "lib/samples.nf";
  const REPORT = "lib/report.nf";

  it("F-323 UX-43: an include draft that drops a used entry reports the call it would break in lib/report.nf", async () => {
    const { lints } = await draft((t) => t.replace("greet ; ", ""), {
      files: files(),
      at: { kind: "include", path: REPORT, index: 0 },
    });
    expect(lints.refused).toBeNull();
    expect(lints.calls).toContainEqual(
      expect.objectContaining({ path: REPORT, code: "undefined-name" }),
    );
  });

  it("F-323 UX-43: a function draft with an unknown name has that diagnostic inside the draft", async () => {
    const { lints } = await draft(
      (t) => t.replace('"Hello, ${name}!"', '"Hello, ${nam}!"'),
      { files: files(), at: { kind: "declaration", path: LIB, name: "greet" } },
    );
    expect(lints.refused).toBeNull();
    expect(lints.draft.map((d) => d.code)).toContain("undefined-name");
  });

  it("F-323 UX-43: a record draft that renames it is applied with its include entry and reports no problems", async () => {
    const { lints } = await draft(
      (t) => t.replace("record Sample", "record Specimen"),
      {
        files: files(),
        at: { kind: "declaration", path: LIB, name: "Sample" },
        name: "Specimen",
      },
    );
    expect(lints.refused).toBeNull();
    expect(lints.draft).toEqual([]);
    expect(lints.calls).toEqual([]);
  });

  it("F-323 UX-43: an include draft naming a missing entry is checked, not refused", async () => {
    const { lints } = await draft((t) => t.replace("Kind }", "Kind ; nope }"), {
      files: files(),
      at: { kind: "include", path: REPORT, index: 0 },
    });
    expect(lints.refused).toBeNull();
    expect(lints.draft.length).toBeGreaterThan(0);
  });
});
