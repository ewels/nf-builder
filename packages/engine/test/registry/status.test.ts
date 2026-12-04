import { describe, expect, it } from "vitest";
import { createEditState } from "../../src/edit/apply";
import { registryFolders } from "../../src/files/registry";
import { installedPackVersions } from "../../src/packs";
import { installChecksum } from "../../src/registry/checksum";
import {
  canUpdate,
  type RegistryModuleInfo,
  registryModuleInfo,
  registryStatus,
  upstreamUrl,
} from "../../src/registry/status";
import { bundleOf } from "../edit/registry-bundles";

const info = (over: Partial<RegistryModuleInfo> = {}): RegistryModuleInfo => ({
  path: "modules/nf-core/fastqc",
  module: "nf-core/fastqc",
  recorded: "aaa",
  current: "aaa",
  nestedIn: null,
  copyBlock: null,
  ...over,
});
const latest = { version: "0.0.0-new" };

describe("registryStatus", () => {
  it("F-506 UX-32: recorded = expected gives version = latest, no update", () => {
    const s = registryStatus(info(), latest, "aaa");
    expect(s).toMatchObject({
      version: "0.0.0-new",
      latest: "0.0.0-new",
      update: null,
      modified: false,
      tracked: true,
      snapshot: "ok",
      upstream: "https://registry.nextflow.io/modules/nf-core/fastqc@0.0.0-new",
    });
  });

  it("F-506 UX-32: recorded ≠ expected gives unknown version and update = latest", () => {
    const s = registryStatus(info(), latest, "bbb");
    expect(s).toMatchObject({
      version: null,
      update: "0.0.0-new",
      tracked: true,
      upstream: "https://registry.nextflow.io/modules/nf-core/fastqc",
    });
  });

  it("F-506 UX-32: a required module has no update of its own, and the copy block is carried", () => {
    const nested = registryStatus(
      info({ recorded: "old", nestedIn: "modules/nf-core/x" }),
      latest,
      "bbb",
    );
    expect(nested).toMatchObject({
      version: null,
      update: null,
      nestedIn: "modules/nf-core/x",
    });
    expect(
      registryStatus(info({ copyBlock: "why" }), latest, "aaa").copyBlock,
    ).toBe("why");
  });

  it("F-506 FI-22: an edited file gives modified", () => {
    const s = registryStatus(info({ current: "ccc" }), latest, "aaa");
    expect(s.modified).toBe(true);
    expect(s.version).toBe("0.0.0-new");
  });

  it("F-506: no .module-info with no match gives untracked, no update; a matching current gives latest", () => {
    const none = registryStatus(
      info({ recorded: null, current: "zzz" }),
      latest,
      "aaa",
    );
    expect(none).toMatchObject({
      tracked: false,
      version: null,
      update: null,
      modified: false,
    });
    const match = registryStatus(
      info({ recorded: null, current: "aaa" }),
      latest,
      "aaa",
    );
    expect(match).toMatchObject({
      tracked: false,
      version: "0.0.0-new",
      update: null,
    });
  });

  it("F-506: missing, live-only and unavailable snapshot states", () => {
    expect(registryStatus(info(), null, null)).toMatchObject({
      snapshot: "missing",
      version: null,
      update: null,
      latest: null,
    });
    expect(registryStatus(info(), { version: null }, null)).toMatchObject({
      snapshot: "live-only",
      version: null,
      update: null,
    });
    expect(registryStatus(info(), "unavailable", null)).toMatchObject({
      snapshot: "unavailable",
      version: null,
      update: null,
    });
  });

  it("F-506 UX-32: upstreamUrl keeps the slashes and encodes each segment and the version", () => {
    expect(upstreamUrl("nf-core/gatk4/applybqsr")).toBe(
      "https://registry.nextflow.io/modules/nf-core/gatk4/applybqsr",
    );
    expect(upstreamUrl("nf-core/fastqc", "0.0.0-6d1763b")).toBe(
      "https://registry.nextflow.io/modules/nf-core/fastqc@0.0.0-6d1763b",
    );
    expect(upstreamUrl("a/b c", "1 2")).toBe(
      "https://registry.nextflow.io/modules/a/b%20c@1%202",
    );
  });
});

describe("registryModuleInfo", () => {
  it("F-506 UX-32: each registry folder with its recorded and current checksum and the folder it is nested in", async () => {
    const bundle = bundleOf("nf-core/bam_applybqsr");
    const files = [...installedFiles(bundle, "modules/nf-core/bam_applybqsr")];
    files.push({ path: "main.nf", text: "workflow {\n}\n" });
    const state = await createEditState(
      installedPackVersions()[0] as string,
      files,
    );
    const { model } = state;
    const pack = registryFolders(model.paths(), model.rules, model.tree);
    const rows = registryModuleInfo(pack, model);
    const top = rows.find((r) => r.path === "modules/nf-core/bam_applybqsr");
    expect(top).toMatchObject({
      module: "nf-core/bam_applybqsr",
      nestedIn: null,
      recorded: installChecksum(bundle),
      current: installChecksum(bundle),
    });
    const nested = rows.filter((r) => r.nestedIn !== null);
    expect(nested.map((r) => r.module).sort()).toEqual([
      "nf-core/gatk4/applybqsr",
      "nf-core/samtools/merge",
    ]);
    for (const r of nested) {
      expect(r.nestedIn).toBe("modules/nf-core/bam_applybqsr");
      expect(r.recorded).toBe(r.current);
    }
  });
});

import { installFiles } from "../../src/registry/checksum";

function installedFiles(
  bundle: ReturnType<typeof bundleOf>,
  folder: string,
): { path: string; text: string }[] {
  return [...installFiles(bundle)].map(([path, text]) => ({
    path: `${folder}/${path}`,
    text,
  }));
}

describe("registryStatus update block (F-507)", () => {
  it("F-507 UX-32: modified + newer latest gives an update, an updateBlock saying Modified locally, and canUpdate false", () => {
    const s = registryStatus(info({ current: "zzz" }), latest, "bbb");
    expect(s.update).toBe("0.0.0-new");
    expect(s.updateBlock).toContain("Modified locally");
    expect(canUpdate(s)).toBe(false);
  });

  it("F-507: untracked and not the latest gives an updateBlock about the missing .module-info", () => {
    const s = registryStatus(
      info({ recorded: null, current: "zzz" }),
      latest,
      "bbb",
    );
    expect(s.update).toBeNull();
    expect(s.updateBlock).toContain(".module-info");
    expect(canUpdate(s)).toBe(false);
  });

  it("F-507: tracked, unmodified, older gives canUpdate true and no updateBlock", () => {
    const s = registryStatus(info(), latest, "bbb");
    expect(s.updateBlock).toBeNull();
    expect(canUpdate(s)).toBe(true);
  });

  it("F-507: at the latest, or nested, or with no known latest: no update and no updateBlock", () => {
    for (const s of [
      registryStatus(info(), latest, "aaa"),
      registryStatus(info({ nestedIn: "modules/nf-core/x" }), latest, "bbb"),
      registryStatus(info({ current: "zzz" }), latest, "aaa"),
      registryStatus(info(), "unavailable", null),
      registryStatus(info({ recorded: null }), null, null),
    ]) {
      expect(s.updateBlock).toBeNull();
      expect(canUpdate(s)).toBe(false);
    }
  });
});
