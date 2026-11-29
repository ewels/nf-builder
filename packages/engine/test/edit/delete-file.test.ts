import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const files = {
  "main.nf":
    "nextflow.enable.types = true\n\ninclude { A } from './modules/local/a/main.nf'\n\nworkflow {\n    A()\n}\n",
  "modules/local/a/main.nf":
    "nextflow.enable.types = true\n\nprocess A {\n    script:\n    'a'\n}\n",
  "modules/local/a/meta.yml": "name: a\n",
  "modules/local/a/.gitkeep": "",
  "README.md": "# Hi\n",
  ".nf-builder/layout.json": "{}\n",
};

describe("F-313 DeleteFile", () => {
  it("F-313 step 2 AR-21: deleteFile removes a file; undo's inverse recreates it byte for byte (AR-23)", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const r = accepted(state, { kind: "deleteFile", path: "README.md" });
    expect(r.patches).toEqual([{ kind: "delete", path: "README.md" }]);
    expect(r.inverse).toEqual([
      { kind: "create", path: "README.md", text: "# Hi\n" },
    ]);
    commit(state, r);
    expect(Object.keys(texts(state))).not.toContain("README.md");
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-313 step 2: deleting a folder removes every file under it, .gitkeep included, as one command", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const r = accepted(state, {
      kind: "deleteFile",
      path: "modules/local/a",
    });
    expect(r.patches.map((p) => `${p.kind}:${p.path}`).sort()).toEqual([
      "delete:modules/local/a/.gitkeep",
      "delete:modules/local/a/main.nf",
      "delete:modules/local/a/meta.yml",
    ]);
    commit(state, r);
    expect(Object.keys(texts(state)).sort()).toEqual([
      ".nf-builder/layout.json",
      "README.md",
      "main.nf",
    ]);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-313 ADR-0055: .nf-builder/layout.json, .nf-builder/ and the root main.nf are refused; an unknown path is not-found", async () => {
    const state = await stateFor(files);
    const why = (path: string) => refused(state, { kind: "deleteFile", path });
    expect(why("nope").code).toBe("not-found");
    expect(why("nope").message).toBe("There is no file or folder nope.");
    for (const path of [".nf-builder/layout.json", ".nf-builder"]) {
      const r = why(path);
      expect(r.code).toBe("invalid");
      expect(r.message).toContain(".nf-builder/");
    }
    const root = why("main.nf");
    expect(root.code).toBe("invalid");
    expect(root.message).toBe("main.nf holds the pipeline's entry workflow.");
  });

  it("F-313 AR-22: every declaration in the files left is unchanged", async () => {
    const state = await stateFor(files);
    const r = accepted(state, { kind: "deleteFile", path: "README.md" });
    commit(state, r);
    expect(texts(state)["main.nf"]).toBe(files["main.nf"]);
    expect(texts(state)["modules/local/a/main.nf"]).toBe(
      files["modules/local/a/main.nf"],
    );
  });

  it("F-313 AR-24: a deleted module leaves its include reporting include-target and nothing else changes", async () => {
    const state = await stateFor(files);
    const r = accepted(state, {
      kind: "deleteFile",
      path: "modules/local/a/main.nf",
    });
    commit(state, r);
    expect(texts(state)["main.nf"]).toBe(files["main.nf"]);
    expect(state.model.diagnostics().map((d) => d.code)).toContain(
      "include-target",
    );
  });
});
