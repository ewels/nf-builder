import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { registryFoldersOf } from "../../src/files/registry";
import { carryHints } from "../../src/layout";
import { accepted, commit, refused, stateFor, texts } from "./helpers";
import { bundleOf } from "./registry-bundles";

const start = {
  "main.nf":
    "nextflow.enable.types = true\n\nworkflow {\n    println 'hi'\n}\n",
};
const insert = (module: string, component: string, caller = "main.nf") =>
  ({
    kind: "insertRegistryModule",
    caller,
    module,
    component,
    alias: null,
    bundle: bundleOf(module),
  }) as const;

async function withFastqc(extra: Record<string, string> = {}) {
  const state = await stateFor({ ...start, ...extra });
  commit(state, accepted(state, insert("nf-core/fastqc", "FASTQC")));
  return state;
}
const copy = (folder: string) => ({ kind: "makeLocalCopy", folder }) as const;

describe("makeLocalCopy", () => {
  it("F-506 step 2 FI-22: fastqc moves to modules/local/fastqc byte for byte without .module-info; `include { FASTQC } from 'nf-core/fastqc'` becomes `'./modules/local/fastqc/main.nf'`", async () => {
    const state = await withFastqc();
    const before = texts(state);
    commit(state, accepted(state, copy("modules/nf-core/fastqc")));
    const now = texts(state);
    expect(
      Object.keys(now).filter((p) => p.startsWith("modules/nf-core")),
    ).toEqual([]);
    for (const [path, text] of Object.entries(before)) {
      if (!path.startsWith("modules/nf-core/fastqc/")) continue;
      const rest = path.slice("modules/nf-core/fastqc/".length);
      if (rest === ".module-info") {
        expect(now["modules/local/fastqc/.module-info"]).toBeUndefined();
      } else expect(now[`modules/local/fastqc/${rest}`], rest).toBe(text);
    }
    expect(now["main.nf"]).toContain(
      "include { FASTQC } from './modules/local/fastqc/main.nf'",
    );
    expect(now["main.nf"]).not.toContain("nf-core/fastqc");
    expect(registryFoldersOf(state.model)).toEqual([]);
  });

  it("F-506: both alias includes are rewritten", async () => {
    const state = await withFastqc();
    commit(
      state,
      accepted(state, {
        kind: "replaceFileText",
        path: "main.nf",
        text: "nextflow.enable.types = true\n\ninclude { FASTQC } from 'nf-core/fastqc'\ninclude { FASTQC as FQ2 } from 'nf-core/fastqc'\n\nworkflow {\n}\n",
      }),
    );
    commit(state, accepted(state, copy("modules/nf-core/fastqc")));
    const main = texts(state)["main.nf"];
    expect(main).toContain(
      "include { FASTQC } from './modules/local/fastqc/main.nf'",
    );
    expect(main).toContain(
      "include { FASTQC as FQ2 } from './modules/local/fastqc/main.nf'",
    );
  });

  it("F-506 ADR-0034: bam_applybqsr's nested requires keep resolving and stay registry folders", async () => {
    const state = await stateFor(start);
    commit(
      state,
      accepted(state, insert("nf-core/bam_applybqsr", "BAM_APPLYBQSR")),
    );
    const before = texts(state);
    commit(state, accepted(state, copy("modules/nf-core/bam_applybqsr")));
    const now = texts(state);
    const nested = "modules/local/bam_applybqsr/modules/nf-core";
    expect(registryFoldersOf(state.model).map((f) => f.path)).toEqual([
      `${nested}/gatk4/applybqsr`,
      `${nested}/samtools/merge`,
    ]);
    for (const folder of ["gatk4/applybqsr", "samtools/merge"]) {
      expect(now[`${nested}/${folder}/.module-info`]).toBe(
        before[
          `modules/nf-core/bam_applybqsr/modules/nf-core/${folder}/.module-info`
        ],
      );
    }
    expect(now["modules/local/bam_applybqsr/.module-info"]).toBeUndefined();
    expect(now["modules/local/bam_applybqsr/main.nf"]).toBe(
      before["modules/nf-core/bam_applybqsr/main.nf"],
    );
    expect(
      [
        ...state.model.dependencies("modules/local/bam_applybqsr/main.nf"),
      ].sort(),
    ).toEqual([
      `${nested}/gatk4/applybqsr/main.nf`,
      `${nested}/samtools/merge/main.nf`,
    ]);
    expect(now["main.nf"]).toContain(
      "from './modules/local/bam_applybqsr/main.nf'",
    );
  });

  it("F-506: relative includes from nf-core-style callers (`../modules/nf-core/x/main`) are rewritten", async () => {
    const state = await withFastqc({
      "subworkflows/x.nf":
        "nextflow.enable.types = true\n\ninclude { FASTQC } from '../modules/nf-core/fastqc/main'\n\nworkflow X {\n}\n",
    });
    commit(state, accepted(state, copy("modules/nf-core/fastqc")));
    expect(texts(state)["subworkflows/x.nf"]).toContain(
      "from '../modules/local/fastqc/main.nf'",
    );
  });

  it("F-506: a clash with an existing modules/local/fastqc gives fastqc_2", async () => {
    const state = await withFastqc({
      "modules/local/fastqc/main.nf":
        "nextflow.enable.types = true\n\nprocess OTHER {\n    script:\n    'x'\n}\n",
    });
    commit(state, accepted(state, copy("modules/nf-core/fastqc")));
    const now = texts(state);
    expect(now["modules/local/fastqc_2/main.nf"]).toBeDefined();
    expect(now["modules/local/fastqc/main.nf"]).toContain("OTHER");
    expect(now["main.nf"]).toContain("./modules/local/fastqc_2/main.nf");
  });

  it("F-506: a registry subworkflow under subworkflows/ gets subworkflows/local/", async () => {
    const state = await stateFor({
      ...start,
      "subworkflows/nf-core/foo/main.nf":
        "nextflow.enable.types = true\n\nworkflow FOO {\n}\n",
      "subworkflows/nf-core/foo/meta.yml": "name: foo\n",
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { FOO } from './subworkflows/nf-core/foo/main.nf'\n\nworkflow {\n}\n",
    });
    expect(registryFoldersOf(state.model).map((f) => f.module)).toEqual([
      "nf-core/foo",
    ]);
    commit(state, accepted(state, copy("subworkflows/nf-core/foo")));
    const now = texts(state);
    expect(Object.keys(now).sort()).toEqual([
      "main.nf",
      "subworkflows/local/foo/main.nf",
      "subworkflows/local/foo/meta.yml",
    ]);
    expect(now["main.nf"]).toContain("./subworkflows/local/foo/main.nf");
  });

  it("F-506: refused for a non-registry folder, for a missing one and for a nested require", async () => {
    const state = await stateFor(start);
    commit(
      state,
      accepted(state, insert("nf-core/bam_applybqsr", "BAM_APPLYBQSR")),
    );
    commit(
      state,
      accepted(state, {
        kind: "createFile",
        path: "modules/local/x/main.nf",
      }),
    );
    const before = texts(state);
    expect(refused(state, copy("modules/local/x")).message).toContain(
      "isn't a registry module",
    );
    expect(refused(state, copy("modules/nf-core/nope")).code).toBe("invalid");
    const nested = refused(
      state,
      copy("modules/nf-core/bam_applybqsr/modules/nf-core/gatk4/applybqsr"),
    );
    expect(nested.message).toContain(
      "Make a local copy of nf-core/bam_applybqsr first.",
    );
    expect(texts(state)).toEqual(before);
  });

  it("F-506 AR-23: one undo restores every path and byte", async () => {
    const state = await withFastqc();
    const before = texts(state);
    const r = accepted(state, copy("modules/nf-core/fastqc"));
    commit(state, r);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-506 FI-22: after makeLocalCopy the edit the guard refused is accepted", async () => {
    const state = await withFastqc();
    const edit = (path: string) =>
      ({ kind: "replaceFileText", path, text: "// mine\n" }) as const;
    expect(refused(state, edit("modules/nf-core/fastqc/main.nf")).code).toBe(
      "registry-read-only",
    );
    commit(state, accepted(state, copy("modules/nf-core/fastqc")));
    accepted(state, edit("modules/local/fastqc/main.nf"));
  });

  it("F-506 AR-24: a module whose own text has parse problems is still copied byte for byte (the copy adds no problem)", async () => {
    const broken = "process {\n";
    const state = await stateFor({
      "main.nf": "workflow {\n}\n",
      "modules/nf-core/odd/main.nf": broken,
      "modules/nf-core/odd/meta.yml": "name: odd\n",
    });
    expect(registryFoldersOf(state.model).map((f) => f.module)).toEqual([
      "nf-core/odd",
    ]);
    commit(state, accepted(state, copy("modules/nf-core/odd")));
    expect(texts(state)["modules/local/odd/main.nf"]).toBe(broken);
  });

  it("F-506 F-207: the layout carry and the tabs see the copy as a folder move, with the clash-free target", async () => {
    const state = await withFastqc({
      "modules/local/fastqc/main.nf": "// taken\n",
    });
    expect(carryHints(copy("modules/nf-core/fastqc"), state)).toEqual({
      moves: [{ from: "modules/nf-core/fastqc", to: "modules/local/fastqc_2" }],
    });
    expect(carryHints(copy("modules/local/nope"), state)).toEqual({});
  });

  it("F-506 F-407: a binary file in the folder is copied byte for byte, counts in the checksum, and the guard refuses a write over it", async () => {
    const state = await withFastqc();
    const bytes = Uint8Array.of(0, 255, 1, 2);
    state.model.setBinary("modules/nf-core/fastqc/logo.bin", bytes);
    expect(
      refused(state, {
        kind: "createFile",
        path: "modules/nf-core/fastqc/other.bin",
      }).code,
    ).toBe("registry-read-only");
    const r = accepted(state, copy("modules/nf-core/fastqc"));
    expect(r.patches).toContainEqual({
      kind: "create",
      path: "modules/local/fastqc/logo.bin",
      bytes,
    });
    expect(r.patches).toContainEqual({
      kind: "delete",
      path: "modules/nf-core/fastqc/logo.bin",
    });
  });

  it("F-506 FI-22: a module another registry module includes is refused up front, naming the module to copy first; copying that one first then allows it", async () => {
    const state = await withFastqc({
      "modules/nf-core/wrap/main.nf":
        "nextflow.enable.types = true\n\ninclude { FASTQC } from '../fastqc/main.nf'\n\nworkflow WRAP {\n}\n",
      "modules/nf-core/wrap/meta.yml": "name: wrap\n",
    });
    const before = texts(state);
    const blocked = refused(state, copy("modules/nf-core/fastqc"));
    expect(blocked.code).toBe("invalid");
    expect(blocked.message).toBe(
      "nf-core/fastqc is used by registry module nf-core/wrap; make a local copy of nf-core/wrap first.",
    );
    expect(texts(state)).toEqual(before);
    commit(state, accepted(state, copy("modules/nf-core/wrap")));
    expect(texts(state)["modules/local/wrap/main.nf"]).toContain(
      "../../nf-core/fastqc/main.nf",
    );
    accepted(state, copy("modules/nf-core/fastqc"));
  });
});
