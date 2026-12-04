import type { LegacyProcess, ScriptSourceFile } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { registryGuard } from "../../src/edit/guards";
import { applyPatches } from "../../src/edit/patches";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { accepted, commit, refused, stateFor, texts } from "./helpers";
import { bundleOf, olderBundleOf } from "./registry-bundles";

const hello = {
  "main.nf":
    "nextflow.enable.types = true\n\nworkflow {\n    println 'hi'\n}\n",
};
const FOLDER = "modules/nf-core/fastqc";

async function withFastqc() {
  const state = await stateFor(hello);
  commit(
    state,
    accepted(state, {
      kind: "insertRegistryModule",
      caller: "main.nf",
      module: "nf-core/fastqc",
      component: "FASTQC",
      alias: null,
      bundle: bundleOf("nf-core/fastqc"),
    }),
  );
  return state;
}

describe("registry guard", () => {
  it("F-506 FI-22: replaceFileText, updateDeclaration, renameDeclaration, createFile and insertRegistryModule targeting a file inside modules/nf-core/fastqc are refused with registry-read-only and nothing changes", async () => {
    const state = await withFastqc();
    const before = texts(state);
    const main = `${FOLDER}/main.nf`;
    const commands = [
      { kind: "replaceFileText", path: main, text: "x\n" },
      {
        kind: "renameDeclaration",
        path: main,
        name: "FASTQC",
        newName: "FASTQC_X",
      },
      { kind: "createFile", path: `${FOLDER}/extra.nf`, text: "" },
      {
        kind: "insertRegistryModule",
        caller: main,
        module: "nf-core/samtools/merge",
        component: "SAMTOOLS_MERGE",
        alias: null,
        bundle: bundleOf("nf-core/samtools/merge"),
      },
    ] as const;
    for (const command of commands) {
      const r = refused(state, command);
      expect(r.code, command.kind).toBe("registry-read-only");
      expect(r.message).toContain("nf-core/fastqc");
      expect(r.message).toContain("Make a local copy");
    }
    const model = state.model.file(main);
    const update = refused(state, {
      kind: "updateDeclaration",
      path: main,
      name: "FASTQC",
      form: {
        ...legacyProcessForm(
          model?.source as ScriptSourceFile,
          model?.declarations.get("FASTQC")?.declaration as LegacyProcess,
          state.catalogue,
        ),
        description: "A note.",
      },
    });
    expect(update.code).toBe("registry-read-only");
    expect(texts(state)).toEqual(before);
  });

  it("F-506: deleting the whole folder is allowed; deleting one file inside is refused; a folder holding one is allowed", async () => {
    const state = await withFastqc();
    expect(
      refused(state, { kind: "deleteFile", path: `${FOLDER}/meta.yml` }).code,
    ).toBe("registry-read-only");
    expect(
      refused(state, { kind: "deleteFile", path: `${FOLDER}/.conda-lock` })
        .code,
    ).toBe("registry-read-only");
    const whole = accepted(state, { kind: "deleteFile", path: FOLDER });
    expect(whole.patches.length).toBeGreaterThan(3);
    const up = accepted(state, { kind: "deleteFile", path: "modules" });
    expect(up.patches.length).toBe(whole.patches.length);
  });

  it("F-506: edits outside registry folders are untouched, and a call into a registry module is still editable", async () => {
    const state = await withFastqc();
    accepted(state, {
      kind: "replaceFileText",
      path: "main.nf",
      text: "// hi\n",
    });
    accepted(state, { kind: "createFile", path: "modules/local/x.nf" });
  });

  it("F-506: undo is not guarded (the inverse patches are applied as they are)", async () => {
    const state = await stateFor(hello);
    const before = texts(state);
    const r = accepted(state, {
      kind: "insertRegistryModule",
      caller: "main.nf",
      module: "nf-core/fastqc",
      component: "FASTQC",
      alias: null,
      bundle: bundleOf("nf-core/fastqc"),
    });
    commit(state, r);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-507 FI-22: updateRegistryModule writes only inside its own folder; a patch into another registry folder is still refused", async () => {
    const state = await withFastqc();
    commit(
      state,
      accepted(state, {
        kind: "insertRegistryModule",
        caller: "main.nf",
        module: "nf-core/samtools/merge",
        component: "SAMTOOLS_MERGE",
        alias: null,
        bundle: bundleOf("nf-core/samtools/merge"),
      }),
    );
    const command = {
      kind: "updateRegistryModule",
      folder: FOLDER,
      bundle: olderBundleOf("nf-core/fastqc"),
    } as const;
    const own = [
      { kind: "create", path: `${FOLDER}/new.txt`, text: "x" },
      { kind: "delete", path: `${FOLDER}/meta.yml` },
    ] as const;
    expect(() => registryGuard(state.model, own, command)).not.toThrow();
    const other = [
      {
        kind: "create",
        path: "modules/nf-core/samtools/merge/new.txt",
        text: "x",
      },
    ] as const;
    expect(() => registryGuard(state.model, other, command)).toThrow(
      /nf-core\/samtools\/merge/,
    );
    // the exemption is for the update command only
    expect(() =>
      registryGuard(state.model, own, {
        kind: "createFile",
        path: `${FOLDER}/new.txt`,
        text: "x",
      }),
    ).toThrow(/read-only/);
  });
});
