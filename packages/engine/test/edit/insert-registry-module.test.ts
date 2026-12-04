import { join } from "node:path";
import type { BundleFiles, InsertRegistryModule } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { readTree } from "../model/read-tree";
import { accepted, commit, node, refused, stateFor, texts } from "./helpers";
import { bundleOf, fixtureText } from "./registry-bundles";

const templates = new URL("../../../lang-2610/templates/", import.meta.url)
  .pathname;
const template = (name: string) =>
  Object.fromEntries(
    readTree(join(templates, name)).map((f) => [f.path, f.text]),
  );

const insert = (
  over: Partial<InsertRegistryModule> = {},
): InsertRegistryModule => ({
  kind: "insertRegistryModule",
  caller: "main.nf",
  module: "nf-core/fastqc",
  component: "FASTQC",
  alias: null,
  bundle: bundleOf("nf-core/fastqc"),
  ...over,
});

const FOLDER = "modules/nf-core/fastqc";
/** The SHA-256 Nextflow computes over the five files of the snapshot's fastqc bundle (the F-102 fixture's too). */
const FASTQC_CHECKSUM =
  "b64b18ed1fe095a8be3354d2b6706c87fbff3c2108214ac7887b428f5227173a";

const FASTQC_FILES = [
  ".conda-lock/linux_amd64-bd-b342db7b694c9af4_1.txt",
  ".conda-lock/linux_arm64-bd-7c8a53b986d9a000_1.txt",
  "environment.yml",
  "main.nf",
  "meta.yml",
];

describe("insertRegistryModule", () => {
  it("F-504 step 1 IO-32: inserting nf-core/fastqc writes every bundle file under modules/nf-core/fastqc/ byte for byte (not tests/) and adds `include { FASTQC } from 'nf-core/fastqc'`", async () => {
    const start = template("hello-world");
    const state = await stateFor(start);
    const result = accepted(state, insert());
    commit(state, result);
    const now = texts(state);
    for (const path of FASTQC_FILES)
      expect(now[`modules/nf-core/fastqc/${path}`], path).toBe(
        (
          bundleOf("nf-core/fastqc").files.find((f) => f.path === path) as {
            text: string;
          }
        ).text,
      );
    expect(Object.keys(now).filter((p) => p.includes("fastqc/tests"))).toEqual(
      [],
    );
    // `nextflow module install` writes this file; the checksum is Nextflow's (ModuleChecksum), confirmed with `nextflow module list`
    expect(now[`${FOLDER}/.module-info`]).toBe(
      `checksum=${FASTQC_CHECKSUM}\nregistryUrl=https\\://registry.nextflow.io/api\n`,
    );
    expect(now["main.nf"]).toContain(
      "include { SAY_HELLO } from './modules/local/say_hello/main.nf'\ninclude { FASTQC } from 'nf-core/fastqc'\n",
    );
  });

  it("F-504 AR-03 ADR-0034: the include resolves with no include diagnostic; the projection's FASTQC ports come from main.nf (LA-23)", async () => {
    const state = await stateFor(template("hello-world"));
    commit(state, accepted(state, insert()));
    commit(
      state,
      accepted(state, {
        kind: "addCall",
        target: { path: "main.nf", workflow: null },
        callee: "FASTQC",
      }),
    );
    const diagnostics = state.model.diagnostics();
    expect(diagnostics.filter((d) => d.code.startsWith("include-"))).toEqual(
      [],
    );
    const fastqc = node(state, "FASTQC@1");
    const outs = "outputs" in fastqc ? fastqc.outputs : [];
    expect(outs.map((p) => p.label)).toEqual(
      expect.arrayContaining(["html", "zip", "versions_fastqc"]),
    );
  });

  it("F-504 LA-14: inserting a legacy module into a typed workflow gives no diagnostic (no warning)", async () => {
    const state = await stateFor(template("hello-world"));
    commit(state, accepted(state, insert()));
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-504 IO-32 ADR-0034: bam_applybqsr's requires are written under modules/nf-core/bam_applybqsr/modules/nf-core/..., and both of its includes resolve", async () => {
    const state = await stateFor(template("blank"));
    commit(
      state,
      accepted(
        state,
        insert({
          module: "nf-core/bam_applybqsr",
          component: "BAM_APPLYBQSR",
          bundle: bundleOf("nf-core/bam_applybqsr"),
        }),
      ),
    );
    const now = texts(state);
    const base = "modules/nf-core/bam_applybqsr";
    for (const path of [
      `${base}/main.nf`,
      `${base}/meta.yml`,
      `${base}/modules/nf-core/gatk4/applybqsr/main.nf`,
      `${base}/modules/nf-core/gatk4/applybqsr/meta.yml`,
      `${base}/modules/nf-core/samtools/merge/main.nf`,
      `${base}/modules/nf-core/samtools/merge/meta.yml`,
    ])
      expect(now[path], path).toBeDefined();
    expect(Object.keys(now).some((p) => p.includes("/tests/"))).toBe(false);
    // every vendored folder has its own .module-info; a folder's checksum covers the modules nested under it
    const infos = Object.keys(now)
      .filter((p) => p.endsWith("/.module-info"))
      .sort();
    expect(infos).toEqual([
      `${base}/.module-info`,
      `${base}/modules/nf-core/gatk4/applybqsr/.module-info`,
      `${base}/modules/nf-core/samtools/merge/.module-info`,
    ]);
    expect(now[`${base}/.module-info`]).toContain(
      "checksum=761a0a3ccd732fa925f1fc009950bfe0f52e85f3196010038ec4cc4f5d386e29\n",
    );
    expect([...state.model.dependencies(`${base}/main.nf`)].sort()).toEqual([
      `${base}/modules/nf-core/gatk4/applybqsr/main.nf`,
      `${base}/modules/nf-core/samtools/merge/main.nf`,
    ]);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-504 IO-32: a bundle path with .., a leading /, a backslash, .module-info or a duplicate is refused and nothing changes", async () => {
    const state = await stateFor(template("hello-world"));
    const before = texts(state);
    const base = bundleOf("nf-core/fastqc");
    const withFile = (path: string): BundleFiles => ({
      ...base,
      files: [...base.files, { path, text: "x" }],
    });
    for (const path of [
      "../x",
      "a/../x",
      "/x",
      "a\\b",
      ".module-info",
      "sub/.module-info",
      "a//b",
      "main.nf",
    ]) {
      const r = refused(state, insert({ bundle: withFile(path) }));
      expect(r.code, path).toBe("invalid");
    }
    expect(texts(state)).toEqual(before);
  });

  it("F-504 IO-32: a bundle's own tests/ and modules/ entries are not written, as Nextflow's install skips them, and they don't change the checksum", async () => {
    const state = await stateFor(template("hello-world"));
    const base = bundleOf("nf-core/fastqc");
    const extra: BundleFiles = {
      ...base,
      files: [
        ...base.files,
        { path: "tests/other.test", text: "x" },
        { path: "modules/inner/main.nf", text: "x" },
        { path: "tests", text: "x" },
      ],
    };
    commit(state, accepted(state, insert({ bundle: extra })));
    const now = texts(state);
    expect(
      Object.keys(now)
        .filter((p) => p.startsWith(`${FOLDER}/`))
        .map((p) => p.slice(FOLDER.length + 1))
        .sort(),
    ).toEqual([...FASTQC_FILES, ".module-info"].sort());
    expect(now[`${FOLDER}/.module-info`]).toContain(FASTQC_CHECKSUM);
  });

  it("F-504 IO-32: a required bundle named like a path (../x) is refused and nothing changes", async () => {
    const state = await stateFor(template("hello-world"));
    const before = texts(state);
    const base = bundleOf("nf-core/fastqc");
    const evil: BundleFiles = {
      ...base,
      requires: [{ ...base, name: "../x" }],
    };
    expect(refused(state, insert({ bundle: evil })).message).toContain(
      "isn't a registry module name",
    );
    expect(texts(state)).toEqual(before);
  });

  it("F-504 open point 3: a bundle with a base64 file is refused with the F-407 message", async () => {
    const state = await stateFor(template("hello-world"));
    const base = bundleOf("nf-core/fastqc");
    const r = refused(
      state,
      insert({
        bundle: {
          ...base,
          files: [...base.files, { path: "data/ref.bin", base64: "AAEC" }],
        },
      }),
    );
    expect(r.message).toContain("data/ref.bin isn't text");
    expect(r.message).toContain("F-407");
    // a binary file in tests/ is never written, so it doesn't block
    accepted(
      state,
      insert({
        bundle: {
          ...base,
          files: [...base.files, { path: "tests/x.bin", base64: "AAEC" }],
        },
      }),
    );
  });

  it("F-504: a present folder is not overwritten; a folder with files but no module, or a bundle without main.nf, is refused", async () => {
    const state = await stateFor({
      ...template("hello-world"),
      "modules/nf-core/fastqc/notes.txt": "x",
    });
    expect(refused(state, insert()).message).toContain(
      "exists but isn't a complete registry module",
    );
    const bare = await stateFor(template("hello-world"));
    const base = bundleOf("nf-core/fastqc");
    expect(
      refused(bare, insert({ bundle: { ...base, files: [] } })).message,
    ).toContain("no main.nf and meta.yml");
    commit(bare, accepted(bare, insert()));
    expect(refused(bare, insert({ alias: "FASTQC_2" })).message).toContain(
      "already in the project",
    );
    // the folder is present: only the include is added, as an alias
    const reuse = accepted(bare, insert({ alias: "FASTQC_2", bundle: null }));
    expect(reuse.patches.map((p) => p.kind)).toEqual(["edit"]);
    commit(bare, reuse);
    expect(texts(bare)["main.nf"]).toContain(
      "include { FASTQC as FASTQC_2 } from 'nf-core/fastqc'",
    );
    expect(texts(bare)["modules/nf-core/fastqc/main.nf"]).toBe(
      fixtureText("nf-core/fastqc", "main.nf"),
    );
  });

  it("F-504: a component main.nf doesn't define, or a name already bound, is refused", async () => {
    const state = await stateFor(template("hello-world"));
    expect(refused(state, insert({ component: "NOPE" })).message).toContain(
      "doesn't define NOPE",
    );
    expect(refused(state, insert({ component: "SAY_HELLO" })).code).toBe(
      "invalid",
    );
    expect(refused(state, insert({ alias: "1x" })).code).toBe("invalid");
  });

  it("F-504 AR-23: one undo after insert + AddCall restores every file byte for byte and removes the folder", async () => {
    const start = template("hello-world");
    const state = await stateFor(start);
    const first = accepted(state, insert());
    commit(state, first);
    const second = accepted(state, {
      kind: "addCall",
      target: { path: "main.nf", workflow: null },
      callee: "FASTQC",
    });
    commit(state, second);
    const mid = applyPatches(new Map(Object.entries(texts(state))), [
      ...second.inverse,
    ]);
    const undone = applyPatches(mid.files, [...first.inverse]);
    expect(Object.fromEntries(undone.files)).toEqual(start);
  });
});
