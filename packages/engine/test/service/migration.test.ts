import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type DeclarationFormResult,
  type EngineRefusal,
  type MigrationPreview,
} from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/legacy_count/main.nf";
const AT = { kind: "declaration", path: MODULE, name: "LEGACY_COUNT" } as const;
const TYPES = [
  { name: "meta", type: "Map" },
  { name: "reads", type: "Path" },
];

const opened = async (files: { path: string; text: string }[]) => {
  const service = createEngineService();
  await service.open({ version, files });
  return service;
};
const start = () => readTree(join(cases, "f306-start"));
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};

describe("F-322 engine service migration", () => {
  it("F-322 step 2 AR-30: migrationPreview changes no revision, file or history; typed is the declaration of the golden and files names main.nf", async () => {
    const service = await opened(start());
    const before = must(await service.formAt(AT)) as DeclarationFormResult;
    const files = (await service.listFiles()) as object;
    const history = await service.history();
    const preview = must(
      await service.migrationPreview({ at: AT, types: TYPES }),
    ) as MigrationPreview;
    expect(preview.revision).toBe(before.revision);
    expect(preview.legacy).toBe(before.text);
    const golden = readTree(join(cases, "f322-migrated")).find(
      (f) => f.path === MODULE,
    )?.text as string;
    // the types flag sits between the file's header comment and the declaration
    expect(golden.replace("nextflow.enable.types = true\n\n", "")).toContain(
      preview.typed,
    );
    expect(preview.files).toEqual([{ path: "main.nf", reads: 2 }]);
    expect(structuredClone(preview)).toEqual(preview);
    expect(
      (must(await service.formAt(AT)) as DeclarationFormResult).revision,
    ).toBe(before.revision);
    expect(await service.listFiles()).toEqual(files);
    expect(await service.history()).toEqual(history);
  });

  it("F-322 step 2: a preview with an empty type still answers, and a blocked process is refused", async () => {
    const service = await opened(start());
    const preview = must(
      await service.migrationPreview({
        at: AT,
        types: [{ name: "reads", type: "Path" }],
      }),
    ) as MigrationPreview;
    expect(preview.typed).toContain("meta: ");
    const blocked = await opened([
      {
        path: "main.nf",
        text: "process P {\n    input:\n    each x\n\n    script:\n    'echo'\n}\n",
      },
    ]);
    const refusal = await blocked.migrationPreview({
      at: { kind: "declaration", path: "main.nf", name: "P" },
      types: [],
    });
    expect(refusal).toMatchObject({ ok: false, code: "invalid" });
  });

  it("F-322 step 1: declarationForm offers the migration for LEGACY_COUNT, and gives null for a typed process, a workflow and a blocked process", async () => {
    const service = await opened(start());
    const form = must(await service.formAt(AT)) as DeclarationFormResult;
    expect(form.migration?.inputs).toEqual([
      { name: "meta", qualifier: "val", type: "" },
      { name: "reads", qualifier: "path", type: "Path" },
    ]);
    const typed = await opened(readTree(join(cases, "f322-migrated")));
    expect(
      (must(await typed.formAt(AT)) as DeclarationFormResult).migration,
    ).toBeNull();
    const blocked = await opened([
      {
        path: "main.nf",
        text: "process P {\n    input:\n    each x\n\n    script:\n    'echo'\n}\n\nworkflow W {\n    take:\n    x\n\n    main:\n    y = x\n\n    emit:\n    y\n}\n",
      },
    ]);
    // a named workflow has no migration either
    expect(
      (
        must(
          await blocked.formAt({
            kind: "declaration",
            path: "main.nf",
            name: "W",
          }),
        ) as DeclarationFormResult
      ).migration,
    ).toBeNull();
    expect(
      (
        must(
          await blocked.formAt({
            kind: "declaration",
            path: "main.nf",
            name: "P",
          }),
        ) as DeclarationFormResult
      ).migration,
    ).toBeNull();
  });
});
