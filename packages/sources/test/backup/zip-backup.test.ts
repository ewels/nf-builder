import { describe, expect, it } from "vitest";
import { BACKUP_MANIFEST } from "../../src/backup/format";
import { type BackupInput, zipBackup } from "../../src/backup/zip-backup";
import { zipProject } from "../../src/export/zip-project";
import { readZip } from "../../src/zip/read-zip";
import { centralEntries } from "../fixtures/zip-attrs";

const NOW = new Date("2026-11-28T10:00:00.000Z");
const meta = (name: string, extra = {}) => ({
  id: `id-${name}`,
  name,
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 2,
  openedAt: 3,
  ...extra,
});
const sample: BackupInput[] = [
  {
    meta: meta("One", { source: { kind: "zip", name: "x.zip" } }),
    files: [
      { path: "main.nf", text: "﻿workflow {}\r\n" },
      { path: ".nf-builder/layout.json", text: "{}" },
      { path: "bin/run.sh", text: "#!/bin/sh\n" },
      { path: "modules/m/resources/usr/bin/t", text: "x" },
    ],
  },
  { meta: meta("Two"), files: [{ path: "main.nf", text: "a\n" }] },
];

describe("zipBackup", () => {
  it("F-406 IO-04 ADR-0062: the manifest sits at the root and every project's files under its own folder, byte for byte, BOM and CRLF kept", () => {
    const { bytes, files } = zipBackup(sample, { now: NOW });
    expect(files).toBe(6);
    const names = centralEntries(bytes).map((e) => e.name);
    expect(names).toContain(BACKUP_MANIFEST);
    expect(names).toContain("One/main.nf");
    expect(names).toContain("Two/main.nf");
    const read = readZip(bytes);
    if (!read.ok) throw new Error(read.message);
    expect(read.stripped).toBeNull();
    const got = new Map(read.candidates.map((c) => [c.path, c.text]));
    expect(got.get("One/main.nf")).toBe("﻿workflow {}\r\n");
    expect(got.get("Two/main.nf")).toBe("a\n");
  });

  it("F-406 IO-02 ADR-0008: .nf-builder/layout.json is always in the backup", () => {
    const { bytes } = zipBackup(sample, { now: NOW });
    expect(centralEntries(bytes).map((e) => e.name)).toContain(
      "One/.nf-builder/layout.json",
    );
  });

  it("F-406 ADR-0062: bin/ and resources/usr/bin/ entries are 0755 per project folder, others and the manifest 0644", () => {
    const { bytes } = zipBackup(sample, { now: NOW });
    const modes = new Map(centralEntries(bytes).map((e) => [e.name, e.mode]));
    expect(modes.get("One/bin/run.sh")).toBe(0o100755);
    expect(modes.get("One/modules/m/resources/usr/bin/t")).toBe(0o100755);
    expect(modes.get("One/main.nf")).toBe(0o100644);
    expect(modes.get(BACKUP_MANIFEST)).toBe(0o100644);
  });

  it("F-406 ADR-0057: the manifest carries each project's meta and source; a project without source has no source key", () => {
    const { bytes } = zipBackup(sample, { now: NOW });
    const read = readZip(bytes);
    if (!read.ok) throw new Error(read.message);
    const text = read.candidates.find((c) => c.path === BACKUP_MANIFEST)?.text;
    const manifest = JSON.parse(text ?? "");
    expect(manifest).toMatchObject({
      format: "nf-builder-backup",
      version: 1,
      createdAt: "2026-11-28T10:00:00.000Z",
    });
    expect(manifest.projects[0]).toEqual({
      folder: "One",
      ...meta("One", { source: { kind: "zip", name: "x.zip" } }),
    });
    expect(manifest.projects[1]).not.toHaveProperty("source");
  });

  it("F-404: zipProject's entries are unchanged by the shared helper", () => {
    const bytes = zipProject(sample[0]?.files ?? [], { folder: "p" });
    const entries = centralEntries(bytes);
    expect(entries.map((e) => [e.name, e.mode, e.os, e.utf8])).toEqual([
      ["p/main.nf", 0o100644, 3, false],
      ["p/.nf-builder/layout.json", 0o100644, 3, false],
      ["p/bin/run.sh", 0o100755, 3, false],
      ["p/modules/m/resources/usr/bin/t", 0o100755, 3, false],
    ]);
  });

  it("F-406: two projects with one name get distinct folders", () => {
    const { bytes } = zipBackup(
      [
        { meta: meta("Same"), files: [{ path: "a", text: "1" }] },
        { meta: meta("same"), files: [{ path: "a", text: "2" }] },
      ],
      { now: NOW },
    );
    const names = centralEntries(bytes).map((e) => e.name);
    expect(names).toContain("Same/a");
    expect(names).toContain("same-2/a");
  });
});
