import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal } from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";
const AT = { kind: "declaration", path: MODULE, name: "GREET" } as const;
const files = () => readTree(join(cases, "f303-configure-start"));

const opened = async () => {
  const service = createEngineService();
  await service.open({ version, files: files() });
  const form = await service.formAt(AT);
  if ("ok" in form) throw new Error("no form");
  return { service, text: form.text };
};
const state = async (
  service: Awaited<ReturnType<typeof opened>>["service"],
) => ({
  files: await Promise.all(files().map((f) => service.readFile(f.path))),
  history: await service.history(),
  diagnostics: await service.diagnostics(),
});

describe("F-321 engine service draftDiagnostics", () => {
  it("F-321 step 1 AR-30: checking a draft changes no revision, file, history or diagnostics", async () => {
    const { service, text } = await opened();
    const before = await state(service);
    const result = await service.draftDiagnostics({
      at: AT,
      text: text
        .replace("name: String", "name: Integer")
        .replace("${name}", "${nam}"),
    });
    if ("ok" in result) throw new Error(result.message);
    expect(result.draft.map((d) => d.code)).toContain("undefined-name");
    expect(result.calls.map((c) => c.code)).toContain("type-mismatch");
    expect(structuredClone(result)).toEqual(result);
    expect(await state(service)).toEqual(before);
    const diagnostics = before.diagnostics;
    if ("ok" in diagnostics) throw new Error("refused");
    expect(result.revision).toBe(diagnostics.revision);
  });

  it("F-321 UX-44: unparseable text is refused as parseDeclaration refuses it; no project is refused", async () => {
    const { service } = await opened();
    const text = "process GREET {";
    const parsed = (await service.parseDeclaration({
      at: AT,
      text,
    })) as EngineRefusal;
    const drafted = (await service.draftDiagnostics({
      at: AT,
      text,
    })) as EngineRefusal;
    expect(drafted.ok).toBe(false);
    expect(drafted.code).toBe("does-not-parse");
    expect(drafted.problems).toEqual(parsed.problems);
    expect(drafted.problems.length).toBeGreaterThan(0);
    await service.close();
    const none = (await service.draftDiagnostics({
      at: AT,
      text,
    })) as EngineRefusal;
    expect(none.code).toBe("no-project");
  });
});
