import { join } from "node:path";
import {
  formName,
  type Projection,
  type TypedProcessForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type DeclarationFormResult,
  type EngineRefusal,
  type ProjectChange,
} from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";
const AT = { kind: "declaration", path: MODULE, name: "GREET" } as const;

const opened = async () => {
  const service = createEngineService();
  await service.open({
    version,
    files: readTree(join(cases, "f303-configure-start")),
  });
  const projection = (
    (await service.project("main.nf", null)) as { projection: Projection }
  ).projection;
  const node = projection.nodes.find((n) => n.label === "GREET")?.id ?? "";
  const form = (await service.declarationForm(
    "main.nf",
    null,
    node,
  )) as DeclarationFormResult;
  return { service, node, form };
};
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};

describe("F-304 engine service declaration code", () => {
  it("F-304 UX-43: declarationForm returns the declaration's text and span", async () => {
    const { form } = await opened();
    const file = readTree(join(cases, "f303-configure-start")).find(
      (f) => f.path === MODULE,
    )?.text as string;
    expect(file.slice(form.span.start, form.span.end)).toBe(form.text);
    expect(form.text.startsWith("/**\n * Writes a greeting.")).toBe(true);
    expect(form.text.endsWith("}")).toBe(true);
  });

  it("F-304 step 1 UX-44: parseDeclaration gives the form of the edited text", async () => {
    const { service, form } = await opened();
    const text = form.text.replace("    input:", "    cpus 2\n\n    input:");
    const parsed = must(await service.parseDeclaration({ at: AT, text }));
    expect(parsed.name).toBe("GREET");
    expect(parsed.form.kind).toBe("typedProcess");
    if (parsed.form.kind === "typedProcess")
      expect(parsed.form.directives[0]).toMatchObject({
        name: "cpus",
        args: "2",
      });
    expect(parsed.choices.directives.length).toBeGreaterThan(20);
    expect(structuredClone(parsed)).toEqual(parsed);
  });

  it("F-304 step 2 UX-44: a text that doesn't parse is refused with problems on the declaration's lines", async () => {
    const { service, form } = await opened();
    const result = await service.parseDeclaration({
      at: AT,
      text: form.text.replace("    cpus", "").replace("input:", "input: )"),
    });
    expect(result).toMatchObject({ ok: false, code: "does-not-parse" });
    const refusal = result as EngineRefusal;
    expect(refusal.problems[0]?.line).toBe(5);
  });

  it("F-304 step 3 UX-43: formatDeclaration prints the declaration the way the formatter does", async () => {
    const { service, form } = await opened();
    const messy = form.text
      .replace("    input:", "  input:")
      .replace("name: String", "name:   String");
    const result = must(
      await service.formatDeclaration({
        at: AT,
        text: messy,
      }),
    );
    expect(result.text).toBe(form.text);
  });

  it("F-304 UX-44: declarationText with no base is what UpdateDeclaration writes for the form", async () => {
    const { service, form } = await opened();
    const edited = { ...form.form, description: "Says hello." };
    const shown = must(
      await service.declarationText({
        at: AT,
        base: null,
        form: edited,
      }),
    );
    const applied = must(
      await service.apply(
        {
          kind: "updateDeclaration",
          path: MODULE,
          name: "GREET",
          form: edited,
        },
        form.revision,
      ),
    ) as ProjectChange;
    const text = applied.files.find((f) => f.path === MODULE)?.text as string;
    expect(text).toContain(shown.text);
    expect(shown.text).toContain("Says hello.");
  });

  it("F-304 UX-44: declarationText over a code text keeps a comment only the code text has", async () => {
    const { service, form } = await opened();
    const base = form.text.replace(
      "    script:",
      "    // only in the code\n    script:",
    );
    const parsed = must(
      await service.parseDeclaration({
        at: AT,
        text: base,
      }),
    );
    const shown = must(
      await service.declarationText({
        at: AT,
        base,
        form: {
          ...(parsed.form as TypedProcessForm),
          description: "Says hello.",
        },
      }),
    );
    expect(shown.text).toContain("// only in the code");
    expect(shown.text).toContain("Says hello.");
  });

  it("F-304: the three calls refuse with no project", async () => {
    const service = createEngineService();
    const request = { at: AT, text: "" };
    for (const result of [
      await service.parseDeclaration(request),
      await service.formatDeclaration(request),
    ])
      expect(result).toMatchObject({ ok: false, code: "no-project" });
    const { form } = await opened();
    expect(
      await service.declarationText({
        at: AT,
        base: null,
        form: form.form,
      }),
    ).toMatchObject({ ok: false, code: "no-project" });
  });
});

describe("F-316 engine service workflow forms", () => {
  const ALIGN = "subworkflows/local/align/main.nf";
  const at = { kind: "declaration", path: ALIGN, name: "ALIGN" } as const;
  const start = async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: readTree(join(cases, "f316-start")),
    });
    return service;
  };

  it("F-316 UX-41: formAt reads a workflow's form with its text and span; declarationForm opens a workflow call", async () => {
    const service = await start();
    const read = must(await service.formAt(at)) as DeclarationFormResult;
    expect(read.at).toEqual(at);
    expect(read.form.kind).toBe("workflow");
    expect(read.text.startsWith("workflow ALIGN {")).toBe(true);
    const file = readTree(join(cases, "f316-start")).find(
      (f) => f.path === ALIGN,
    )?.text as string;
    expect(file.slice(read.span.start, read.span.end)).toBe(read.text);
    const projection = (
      (await service.project("main.nf", null)) as { projection: Projection }
    ).projection;
    const call = projection.nodes.find((n) => n.label === "ALIGN")?.id ?? "";
    const viaNode = must(
      await service.declarationForm("main.nf", null, call),
    ) as DeclarationFormResult;
    expect(viaNode.at).toEqual(at);
    expect(structuredClone(viaNode)).toEqual(viaNode);
    expect(
      await service.formAt({ kind: "params", path: "main.nf" }),
    ).toMatchObject({ ok: false });
  });

  it("F-316 UX-43 ADR-0069: a workflow's code parses as a workflow; a process's text for it is refused with WRONG_KIND", async () => {
    const service = await start();
    const read = must(await service.formAt(at)) as DeclarationFormResult;
    const parsed = must(
      await service.parseDeclaration({ at, text: read.text }),
    );
    expect(parsed).toMatchObject({ name: "ALIGN", form: { kind: "workflow" } });
    const wrong = await service.parseDeclaration({
      at,
      text: "process ALIGN {\n    script:\n    'x'\n}",
    });
    expect(wrong).toMatchObject({ ok: false, code: "does-not-parse" });
    expect((wrong as EngineRefusal).message).toContain(
      "can't change what kind",
    );
    // the Code tab's text for a form: the declaration alone, the take row gone
    const form = read.form as import("@nf-builder/lang-core").WorkflowForm;
    const shown = must(
      await service.declarationText({
        at,
        base: null,
        form: { ...form, takes: form.takes.filter((t) => t.name !== "index") },
      }),
    );
    expect(shown.text).not.toContain("index");
    expect(shown.text).toContain("reads: Channel<String>");
  });

  it("F-306 UX-43 ADR-0069: a legacy process opens on its call, its code parses as legacy, typed text for it is refused with WRONG_KIND, and the Code tab text for a form keeps it legacy", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: readTree(join(cases, "f306-start")),
    });
    const projection = (
      (await service.project("main.nf", null)) as { projection: Projection }
    ).projection;
    const node =
      projection.nodes.find((n) => n.label === "LEGACY_COUNT")?.id ?? "";
    const read = must(
      await service.declarationForm("main.nf", null, node),
    ) as DeclarationFormResult;
    expect(read.form.kind).toBe("legacyProcess");
    expect(read.choices.qualifiers?.inputs).toContain("tuple");
    const at = read.at;
    const parsed = must(
      await service.parseDeclaration({ at, text: read.text }),
    );
    expect(parsed).toMatchObject({
      name: "LEGACY_COUNT",
      form: { kind: "legacyProcess" },
    });
    const wrong = await service.parseDeclaration({
      at,
      text: "nextflow.enable.types = true\n\nprocess LEGACY_COUNT {\n    input:\n    x: String\n\n    script:\n    'x'\n}",
    });
    expect(wrong).toMatchObject({ ok: false });
    // typed text without the flag doesn't parse as legacy; a workflow's text is another kind
    expect(
      await service.parseDeclaration({
        at,
        text: "process LEGACY_COUNT {\n    input:\n    x: String\n\n    script:\n    'x'\n}",
      }),
    ).toMatchObject({ ok: false });
    const other = await service.parseDeclaration({
      at,
      text: "workflow LEGACY_COUNT {\n    main:\n    println('x')\n}",
    });
    expect((other as EngineRefusal).message).toContain(
      "can't change what kind",
    );
    const form = read.form as import("@nf-builder/lang-core").LegacyProcessForm;
    const shown = must(
      await service.declarationText({
        at,
        base: null,
        form: { ...form, description: "Counts reads." },
      }),
    );
    expect(shown.text).toContain("Counts reads.");
    expect(shown.text).not.toContain("nextflow.enable.types");
    expect(shown.text).toContain("tuple val(meta), path(reads)");
  });

  it("F-316 UX-32: declarationForm on an aliased call (ALIGN as MAP) addresses the declared name", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: readTree(join(cases, "f307-workflow-tabs")),
    });
    const form = must(
      await service.declarationForm("main.nf", null, "main.nf#/mapped"),
    ) as DeclarationFormResult;
    expect(form.at).toEqual({
      kind: "declaration",
      path: "subworkflows/local/align/main.nf",
      name: "ALIGN",
    });
    expect(formName(form.form)).toBe("ALIGN");
  });
});
