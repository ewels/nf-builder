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
  LAYOUT_PATH,
  type ProjectChange,
} from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";

const opened = async () => {
  const service = createEngineService();
  const files = readTree(join(cases, "f303-configure-start"));
  const summary = await service.open({ version, files });
  const projection = (
    (await service.project("main.nf", null)) as { projection: Projection }
  ).projection;
  return { service, summary, projection, files };
};
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};
const snapshot = async (
  service: ReturnType<typeof createEngineService>,
  paths: readonly string[],
) =>
  Object.fromEntries(
    await Promise.all(paths.map(async (p) => [p, await service.readFile(p)])),
  );

describe("F-303 engine service declarationForm", () => {
  it("F-303 UX-41: declarationForm returns the form and choices of a typed process node, and the result survives structuredClone", async () => {
    const { service, projection } = await opened();
    const greet = projection.nodes.find((n) => n.label === "GREET");
    const result = must(
      await service.declarationForm("main.nf", null, greet?.id ?? ""),
    ) as DeclarationFormResult;
    expect(result.at).toEqual({
      kind: "declaration",
      path: MODULE,
      name: "GREET",
    });
    expect(formName(result.form)).toBe("GREET");
    expect((result.form as TypedProcessForm).inputs).toHaveLength(1);
    expect(result.choices.directives.length).toBeGreaterThan(20);
    expect(result.choices.types).toEqual(
      expect.arrayContaining(["Boolean", "Record", "Tuple", "Path"]),
    );
    expect(structuredClone(result)).toEqual(result);
  });

  it("F-303: declarationForm refuses an unknown node, a node that isn't a typed process, and a call with no project", async () => {
    const { service, projection } = await opened();
    // a node with no form: a code node (F-305 gave chains and factories theirs)
    const lone = createEngineService();
    await lone.open({
      version,
      files: [
        {
          path: "main.nf",
          text: "nextflow.enable.types = true\n\nworkflow {\n    println('hi')\n}\n",
        },
      ],
    });
    const codeNode = (
      (await lone.project("main.nf", null)) as { projection: Projection }
    ).projection.nodes.find((n) => n.kind === "code");
    expect(codeNode).toBeDefined();
    const unknown = await service.declarationForm(
      "main.nf",
      null,
      "main.nf#/nope@1",
    );
    expect(unknown).toMatchObject({ ok: false, code: "not-found" });
    const other = await lone.declarationForm(
      "main.nf",
      null,
      codeNode?.id ?? "x",
    );
    expect(other).toMatchObject({ ok: false });
    await lone.close();
    await service.close();
    expect(await service.declarationForm("main.nf", null, "x")).toMatchObject({
      ok: false,
      code: "no-project",
    });
  });
});

describe("F-303 engine service update and rename", () => {
  it("F-303 AR-23 ADR-0051: updateDeclaration then renameDeclaration under one group is one undo step restoring every byte and the sidecar", async () => {
    const { service, summary, projection, files } = await opened();
    const greet = projection.nodes.find((n) => n.label === "GREET");
    const key = greet?.id ?? "";
    await service.setLayout({
      path: "main.nf",
      workflow: null,
      positions: { [key]: { x: 10, y: 20 } },
      replace: false,
      revision: summary.revision,
    });
    const paths = [...files.map((f) => f.path), LAYOUT_PATH];
    const start = await snapshot(service, paths);
    const form = must(
      await service.declarationForm("main.nf", null, key),
    ) as DeclarationFormResult;
    const group = { group: "popup-1", label: "Edit process HELLO" };
    const one = must(
      await service.apply(
        {
          kind: "updateDeclaration",
          path: MODULE,
          name: "GREET",
          form: {
            ...(form.form as TypedProcessForm),
            description: "Says hello.",
          },
        },
        form.revision,
        group,
      ),
    ) as ProjectChange;
    const two = must(
      await service.apply(
        {
          kind: "renameDeclaration",
          path: MODULE,
          name: "GREET",
          newName: "HELLO",
        },
        one.revision,
        { group: "popup-1" },
      ),
    ) as ProjectChange;
    expect(two.history).toMatchObject({
      undo: "Edit process HELLO",
      undoCount: 1,
    });
    expect(await service.readFile(MODULE)).toContain("process HELLO");
    expect(await service.readFile(LAYOUT_PATH)).toContain("main.nf#/greet");
    await service.undo(two.revision);
    expect(await snapshot(service, paths)).toEqual(start);
  });

  it("F-303 point 5 LA-12 AR-23: renaming a process and moving its folder under one group is one undo step that restores the paths, the bytes and the sidecar", async () => {
    const { service, summary, projection, files } = await opened();
    const key = projection.nodes.find((n) => n.label === "GREET")?.id ?? "";
    const set = must(
      await service.setLayout({
        path: "main.nf",
        workflow: null,
        positions: { [key]: { x: 10, y: 20 } },
        replace: false,
        revision: summary.revision,
      }),
    ) as { revision: number };
    const paths = [...files.map((f) => f.path), LAYOUT_PATH];
    const start = await snapshot(service, paths);
    const group = { group: "popup-2", label: "Edit process HELLO" };
    const one = must(
      await service.apply(
        {
          kind: "renameDeclaration",
          path: MODULE,
          name: "GREET",
          newName: "HELLO",
        },
        set.revision,
        group,
      ),
    ) as ProjectChange;
    const two = must(
      await service.apply(
        {
          kind: "moveFile",
          path: "modules/local/greet",
          newPath: "modules/local/hello",
        },
        one.revision,
        { group: "popup-2" },
      ),
    ) as ProjectChange;
    expect(two.history).toMatchObject({
      undo: "Edit process HELLO",
      undoCount: 1,
    });
    const moved = "modules/local/hello/main.nf";
    expect(await service.readFile(moved)).toContain("process HELLO");
    expect(await service.readFile("main.nf")).toContain(
      "include { HELLO } from './modules/local/hello/main.nf'",
    );
    expect(await service.readFile(LAYOUT_PATH)).toContain("main.nf#/greet");
    const undone = must(await service.undo(two.revision)) as ProjectChange;
    expect(await snapshot(service, paths)).toEqual(start);
    expect(await service.readFile(moved)).toBeNull();
    await service.redo(undone.revision);
    expect(await service.readFile(moved)).toContain("process HELLO");
  });

  it("F-303 AR-24 UX-44: a refused updateDeclaration comes back with its field problems and changes nothing", async () => {
    const { service, projection } = await opened();
    const key = projection.nodes.find((n) => n.label === "GREET")?.id ?? "";
    const form = must(
      await service.declarationForm("main.nf", null, key),
    ) as DeclarationFormResult;
    const refused = await service.apply(
      {
        kind: "updateDeclaration",
        path: MODULE,
        name: "GREET",
        form: {
          ...(form.form as TypedProcessForm),
          outputs: (form.form as TypedProcessForm).outputs.map((o) => ({
            ...o,
            mode: "expression",
            value: "file(",
          })),
        },
      },
      form.revision,
    );
    expect(refused).toMatchObject({
      ok: false,
      fields: [{ field: { section: "outputs", row: 0, part: "value" } }],
    });
    expect(structuredClone(refused)).toEqual(refused);
  });
});
