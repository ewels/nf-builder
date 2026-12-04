import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngineService } from "../../src";
import { moduleSpecDiagnostics } from "../../src/module-spec/validate";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";
import { load } from "../module-spec/helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const version = installedPackVersions()[0] as string;
const SCRIPT =
  'process P {\n    input:\n    val x\n    path y\n\n    output:\n    path "o", emit: o\n\n    script:\n    "true"\n}\n';

const diagnose = async (meta: string, script = SCRIPT) => {
  const { file, catalogue } = await load(script);
  return moduleSpecDiagnostics("m/meta.yml", meta, file, catalogue);
};

describe("F-604 meta.yml diagnostics", () => {
  it("F-604 ADR-0059: a syntax error is a module-spec-yaml error", async () => {
    const d = await diagnose("name: [\n");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ severity: "error", code: "module-spec-yaml" });
    expect(d[0]?.range.line).toBeGreaterThanOrEqual(1);
  });

  it("F-604: count mismatches use ModuleValidator's wording", async () => {
    const d = await diagnose(
      "input:\n  - name: x\n    type: string\n    description: d\n",
    );
    expect(d.map((x) => x.message)).toEqual([
      "Module spec has 1 inputs but module declares 2 inputs",
      "Module spec has 0 outputs but module declares 1 outputs",
    ]);
    expect(
      d.every(
        (x) => x.code === "module-spec-count" && x.severity === "warning",
      ),
    ).toBe(true);
    const wf = await diagnose(
      "input: []\n",
      "workflow W {\n    take:\n    a\n    b\n\n    main:\n    c = a\n\n    emit:\n    c\n}\n",
    );
    expect(wf.map((x) => x.message)).toContain(
      "Module spec has 0 inputs but workflow declares 2 take(s)",
    );
  });

  it("F-604: placeholders are warnings", async () => {
    const d = await diagnose(
      "input:\n  - name: x\n    type: 'TODO: Add type'\n    description: 'TODO: Add description'\n  - name: y\n    type: file\n    description: ok\noutput:\n  - name: o\n    type: file\n    description: ok\n",
    );
    expect(d.map((x) => [x.code, x.message])).toEqual([
      ["module-spec-placeholder", "Placeholder description for input[0] (x)"],
      ["module-spec-placeholder", "Placeholder type for input[0] (x)"],
    ]);
    expect(d[0]?.range.line).toBe(2);
  });

  it("F-604: a matching meta.yml has none, and the diagnoser reports them for meta.yml files but not in registry folders", async () => {
    const matching =
      "input:\n  - name: x\n    type: string\n    description: d\n  - name: y\n    type: file\n    description: d\noutput:\n  - name: o\n    type: file\n    description: d\n";
    expect(await diagnose(matching)).toEqual([]);
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "modules/local/a/main.nf", text: SCRIPT },
        { path: "modules/local/a/meta.yml", text: "name: [\n" },
      ],
    });
    const report = await service.diagnostics();
    expect(JSON.stringify(report)).toContain("module-spec-yaml");
    // F-604: registry folders get none (read-only, FI-22)
    const registry = createEngineService();
    await registry.open({
      version,
      files: readTree(join(cases, "f504-insert-fastqc")),
    });
    const all = await registry.diagnostics();
    expect(JSON.stringify(all)).not.toContain("module-spec-");
  });
});
