import type { ImportFolder } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const start = {
  "main.nf": "workflow {\n}\n",
  "nextflow.config": "docker.enabled = false\n",
};

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1]);

const importOf = (over: Partial<ImportFolder> = {}): ImportFolder => ({
  kind: "importFolder",
  folder: "pipelines/greetings",
  files: [
    {
      path: "main.nf",
      text: "nextflow.enable.types = true\n\nworkflow {\n}\n",
    },
    // does not parse: imported text is exempt from AR-24
    { path: "workflows/broken.nf", text: "process {{{\n" },
    { path: "assets/logo.png", bytes: PNG },
    { path: "README.md", text: "" },
  ],
  ...over,
});

describe("importFolder", () => {
  it("F-414 IO-23 AR-23: ImportFolder creates every file under the folder, text and bytes, and undoes to the exact bytes", async () => {
    const state = await stateFor(start);
    const before = texts(state);
    const result = accepted(state, importOf());
    expect(result.patches.map((p) => p.path)).toEqual([
      "pipelines/greetings/main.nf",
      "pipelines/greetings/workflows/broken.nf",
      "pipelines/greetings/assets/logo.png",
      "pipelines/greetings/README.md",
    ]);
    const logo = result.patches.find((p) => p.path.endsWith("logo.png"));
    expect(logo).toEqual({
      kind: "create",
      path: "pipelines/greetings/assets/logo.png",
      bytes: PNG,
    });
    commit(state, result);
    const now = texts(state);
    expect(now["pipelines/greetings/workflows/broken.nf"]).toBe(
      "process {{{\n",
    );
    expect(state.model.isBinary("pipelines/greetings/assets/logo.png")).toBe(
      true,
    );
    // the model's text map leaves out binary files, so replay the patches over the starting texts
    const written = applyPatches(
      new Map(Object.entries(before)),
      result.patches,
    );
    const undone = applyPatches(written.files, result.inverse);
    expect(Object.fromEntries(undone.files)).toEqual(before);
    expect(result.inverse.every((p) => p.kind === "delete")).toBe(true);
  });

  it("F-414 IO-23: ImportFolder refuses a taken or managed folder, a bad or duplicate path and an empty list, and changes nothing", async () => {
    const state = await stateFor({
      ...start,
      "pipelines/taken/main.nf": "workflow x {\n}\n",
    });
    const before = texts(state);
    for (const command of [
      importOf({ folder: "pipelines/taken" }),
      importOf({ folder: "pipelines/taken/main.nf" }),
      importOf({ folder: ".nf-builder/x" }),
      importOf({ folder: "main.nf" }),
      importOf({ files: [] }),
      importOf({
        files: [
          { path: "a.nf", text: "" },
          { path: "a.nf", text: "" },
        ],
      }),
      importOf({ files: [{ path: "../x.nf", text: "" }] }),
      importOf({
        files: [
          { path: "a", text: "" },
          { path: "a/b.nf", text: "" },
        ],
      }),
    ]) {
      const r = refused(state, command);
      expect(r.code, JSON.stringify(command)).toBe("invalid");
    }
    expect(texts(state)).toEqual(before);
  });

  it("F-414 FI-22: ImportFolder into a registry module folder is refused", async () => {
    const state = await stateFor({
      ...start,
      "modules/nf-core/fastqc/main.nf": "process FASTQC {\n}\n",
      "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
      "modules/nf-core/fastqc/.module-info": "x\n",
    });
    const r = refused(state, importOf({ folder: "modules/nf-core/fastqc/x" }));
    expect(["registry-read-only", "invalid"]).toContain(r.code);
  });

  it("F-414 AR-20: ImportFolder is plain data and applying it twice gives equal results", async () => {
    const state = await stateFor(start);
    const command = importOf();
    expect(structuredClone(command)).toEqual(command);
    expect(accepted(state, command)).toEqual(accepted(state, command));
  });
});
