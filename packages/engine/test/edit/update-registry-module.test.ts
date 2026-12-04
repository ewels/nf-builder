import type { BundleFiles, UpdateRegistryModule } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { accepted, commit, refused, stateFor, texts } from "./helpers";
import { bundleOf, olderBundleOf } from "./registry-bundles";

const hello = {
  "main.nf":
    "nextflow.enable.types = true\n\nworkflow {\n    println 'hi'\n}\n",
};
const FOLDER = "modules/nf-core/fastqc";
const BAM = "modules/nf-core/bam_applybqsr";

const insertOf = (module: string, component: string, bundle: BundleFiles) =>
  ({
    kind: "insertRegistryModule",
    caller: "main.nf",
    module,
    component,
    alias: null,
    bundle,
  }) as const;

async function withInserted(
  module: string,
  component: string,
  bundle: BundleFiles,
) {
  const state = await stateFor(hello);
  commit(state, accepted(state, insertOf(module, component, bundle)));
  return state;
}

const update = (folder: string, bundle: BundleFiles): UpdateRegistryModule => ({
  kind: "updateRegistryModule",
  folder,
  bundle,
});

const edited = (
  bundle: BundleFiles,
  path: string,
  text: string,
): BundleFiles => ({
  ...bundle,
  files: bundle.files.map((f) => (f.path === path ? { path, text } : f)),
});

describe("updateRegistryModule", () => {
  it("F-507 step 1 IO-32: Update replaces an older nf-core/fastqc with 0.0.0-6d1763b: the files equal a fresh insert of the latest byte for byte, .module-info included, and main.nf is untouched", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const fresh = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      bundleOf("nf-core/fastqc"),
    );
    const before = texts(state);
    expect(before[`${FOLDER}/.module-info`]).not.toBe(
      texts(fresh)[`${FOLDER}/.module-info`],
    );
    commit(state, accepted(state, update(FOLDER, bundleOf("nf-core/fastqc"))));
    expect(texts(state)).toEqual(texts(fresh));
    expect(texts(state)["main.nf"]).toBe(before["main.nf"]);
  });

  it("F-507 step 1: one command, one inverse: applying the inverse restores the older folder byte for byte", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const before = texts(state);
    const r = accepted(state, update(FOLDER, bundleOf("nf-core/fastqc")));
    commit(state, r);
    const back = applyPatches(new Map(Object.entries(texts(state))), r.inverse);
    expect(Object.fromEntries(back.files)).toEqual(before);
  });

  it("F-507 step 2 UX-32: a folder modified locally is refused (raw write of main.nf), the message says Modified locally and nothing changes", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const path = `${FOLDER}/main.nf`;
    state.model.setFile(path, `${texts(state)[path]}// mine\n`);
    const before = texts(state);
    const r = refused(state, update(FOLDER, bundleOf("nf-core/fastqc")));
    expect(r.code).toBe("invalid");
    expect(r.message).toContain("Modified locally");
    expect(r.message).toContain("Nothing was changed.");
    expect(texts(state)).toEqual(before);
  });

  it("F-507 IO-32: an edited nested require makes the parent modified, so Update is refused", async () => {
    const state = await withInserted(
      "nf-core/bam_applybqsr",
      "BAM_APPLYBQSR",
      bundleOf("nf-core/bam_applybqsr"),
    );
    const path = `${BAM}/modules/nf-core/samtools/merge/main.nf`;
    state.model.setFile(path, `${texts(state)[path]}// mine\n`);
    const newer = {
      ...bundleOf("nf-core/bam_applybqsr"),
      version: "0.0.0-next",
      files: [
        ...bundleOf("nf-core/bam_applybqsr").files,
        { path: "NEW.txt", text: "new\n" },
      ],
    };
    expect(refused(state, update(BAM, newer)).message).toContain(
      "Modified locally",
    );
  });

  it("F-507: an untracked folder (no .module-info) is refused", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    state.model.deleteFile(`${FOLDER}/.module-info`);
    const r = refused(state, update(FOLDER, bundleOf("nf-core/fastqc")));
    expect(r.message).toContain(".module-info");
    expect(r.message).toContain("Nothing was changed.");
  });

  it("F-507: a nested require folder (nf-core/samtools/merge under bam_applybqsr) is refused: updated with its parent", async () => {
    const state = await withInserted(
      "nf-core/bam_applybqsr",
      "BAM_APPLYBQSR",
      bundleOf("nf-core/bam_applybqsr"),
    );
    const r = refused(
      state,
      update(
        `${BAM}/modules/nf-core/samtools/merge`,
        bundleOf("nf-core/samtools/merge"),
      ),
    );
    expect(r.message).toContain("is part of nf-core/bam_applybqsr");
    expect(r.message).toContain("updated with it");
  });

  it("F-507: a folder that isn't a registry folder is refused", async () => {
    const state = await stateFor(hello);
    expect(
      refused(state, update("modules/nope", bundleOf("nf-core/fastqc")))
        .message,
    ).toContain("isn't a registry module folder");
  });

  it("F-507: a folder already at the bundle's release is refused", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      bundleOf("nf-core/fastqc"),
    );
    const r = refused(state, update(FOLDER, bundleOf("nf-core/fastqc")));
    expect(r.message).toContain("already at 0.0.0-6d1763b");
  });

  it("F-507: a bundle for another module is refused", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const r = refused(
      state,
      update(FOLDER, bundleOf("nf-core/samtools/merge")),
    );
    expect(r.message).toContain("nf-core/samtools/merge");
    expect(r.message).toContain("Nothing was changed.");
  });

  it("F-507 IO-32: requires that change between releases: the dropped nested folder is deleted, the changed one is rewritten, every nested .module-info equals a fresh insert's", async () => {
    const latest = bundleOf("nf-core/bam_applybqsr");
    const merge = bundleOf("nf-core/samtools/merge");
    const older: BundleFiles = {
      ...latest,
      version: "0.0.0-old",
      requires: [
        {
          ...merge,
          files: [...merge.files, { path: "EXTRA.txt", text: "extra\n" }],
        },
        {
          ...bundleOf("nf-core/gatk4/applybqsr"),
          name: "nf-core/gatk4/dropped",
        },
      ],
    };
    const plain = await withInserted(
      "nf-core/bam_applybqsr",
      "BAM_APPLYBQSR",
      older,
    );
    const fresh = await withInserted(
      "nf-core/bam_applybqsr",
      "BAM_APPLYBQSR",
      latest,
    );
    expect(
      texts(plain)[`${BAM}/modules/nf-core/samtools/merge/EXTRA.txt`],
    ).toBe("extra\n");
    expect(
      Object.keys(texts(plain)).some((p) => p.includes("gatk4/dropped")),
    ).toBe(true);
    commit(plain, accepted(plain, update(BAM, latest)));
    expect(texts(plain)).toEqual(texts(fresh));
  });

  it("F-507: a release whose main.nf no longer defines an included name is refused, naming the name and the includer", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const latest = bundleOf("nf-core/fastqc");
    const main = (
      latest.files.find((f) => f.path === "main.nf") as { text: string }
    ).text;
    const renamed = edited(
      latest,
      "main.nf",
      main.replaceAll("FASTQC", "FASTQC_NEW"),
    );
    const before = texts(state);
    const r = refused(state, update(FOLDER, renamed));
    expect(r.message).toContain("FASTQC");
    expect(r.message).toContain("included by main.nf");
    expect(r.message).toContain("Nothing was changed.");
    expect(texts(state)).toEqual(before);
  });

  it("F-507: a port change in the new release is applied; the caller gets diagnostics, not a refusal", async () => {
    const state = await withInserted(
      "nf-core/fastqc",
      "FASTQC",
      olderBundleOf("nf-core/fastqc"),
    );
    const latest = bundleOf("nf-core/fastqc");
    const main = (
      latest.files.find((f) => f.path === "main.nf") as { text: string }
    ).text;
    const changed = edited(
      latest,
      "main.nf",
      main.replace("input:\n", "input:\n    val extra\n"),
    );
    expect(changed).not.toEqual(latest);
    const r = accepted(state, update(FOLDER, changed));
    commit(state, r);
    expect(texts(state)[`${FOLDER}/main.nf`]).toContain("val extra");
  });
});
