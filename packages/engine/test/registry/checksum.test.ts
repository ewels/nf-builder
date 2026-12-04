import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  folderChecksum,
  installChecksum,
  installFiles,
  installFilesAt,
  parseModuleInfo,
} from "../../src/registry/checksum";
import { bundleOf } from "../edit/registry-bundles";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url);
const infoOf = (path: string) =>
  parseModuleInfo(readFileSync(new URL(path, cases), "utf8"));

describe("registry checksums", () => {
  it("F-506 ADR-0088: installChecksum(fastqc bundle) equals the checksum in f504-insert-fastqc's .module-info", () => {
    const info = infoOf(
      "f504-insert-fastqc/modules/nf-core/fastqc/.module-info",
    );
    expect(info.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(installChecksum(bundleOf("nf-core/fastqc"))).toBe(info.checksum);
    expect(info.registryUrl).toBe("https://registry.nextflow.io/api");
  });

  it("F-506: the bam_applybqsr tree equals its case's three .module-info checksums", () => {
    const files = installFiles(bundleOf("nf-core/bam_applybqsr"));
    const base = "f504-insert-subworkflow/modules/nf-core/bam_applybqsr";
    const folders: Record<string, string> = {
      "": base,
      "modules/nf-core/gatk4/applybqsr": `${base}/modules/nf-core/gatk4/applybqsr`,
      "modules/nf-core/samtools/merge": `${base}/modules/nf-core/samtools/merge`,
    };
    for (const [folder, dir] of Object.entries(folders)) {
      const recorded = infoOf(`${dir}/.module-info`).checksum;
      expect(folderChecksum(folder, files), folder || "top").toBe(recorded);
      expect(files.get(`${folder ? `${folder}/` : ""}.module-info`)).toBe(
        readFileSync(new URL(`${dir}/.module-info`, cases), "utf8"),
      );
    }
    expect(installChecksum(bundleOf("nf-core/bam_applybqsr"))).toBe(
      infoOf(`${base}/.module-info`).checksum,
    );
  });

  it("F-506: folderChecksum ignores .module-info at any depth", () => {
    const a = new Map([
      ["m/main.nf", "x"],
      ["m/sub/y.txt", "y"],
    ]);
    const b = new Map([
      ...a,
      ["m/.module-info", "checksum=1"],
      ["m/sub/.module-info", "checksum=2"],
    ]);
    expect(folderChecksum("m", b)).toBe(folderChecksum("m", a));
    expect(folderChecksum("m", a)).not.toBe(
      folderChecksum("m", new Map([["m/main.nf", "x"]])),
    );
  });

  it("F-506: parseModuleInfo reads the properties file and unescapes the colon; missing keys are null", () => {
    expect(
      parseModuleInfo("checksum=abc\nregistryUrl=https\\://r.example/api\n"),
    ).toEqual({ checksum: "abc", registryUrl: "https://r.example/api" });
    expect(parseModuleInfo("# nothing\n")).toEqual({
      checksum: null,
      registryUrl: null,
    });
  });

  it("F-507: installFilesAt(b, folder) equals installFiles(b) re-rooted at folder", () => {
    for (const name of ["nf-core/fastqc", "nf-core/bam_applybqsr"]) {
      const b = bundleOf(name);
      const at = installFilesAt(b, "modules/x/y");
      expect(at).toEqual(
        new Map([...installFiles(b)].map(([p, t]) => [`modules/x/y/${p}`, t])),
      );
      expect(installFilesAt(b, "")).toEqual(installFiles(b));
    }
  });
});
