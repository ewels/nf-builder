import { describe, expect, it } from "vitest";
import { BACKUP_MANIFEST } from "../../src/backup/format";
import { readBackup } from "../../src/backup/read-backup";
import { type BackupInput, zipBackup } from "../../src/backup/zip-backup";
import { IMPORT_LIMITS } from "../../src/import/limits";
import { readZip, type ZipRead } from "../../src/zip/read-zip";
import { zipOf } from "../fixtures/zips";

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
const projects: BackupInput[] = [
  {
    meta: meta("One", { source: { kind: "zip", name: "x.zip" } }),
    files: [
      { path: "main.nf", text: "﻿workflow {}\r\n" },
      { path: ".nf-builder/layout.json", text: "{}" },
    ],
  },
  { meta: meta("Two"), files: [{ path: "a/b.nf", text: "b\n" }] },
  { meta: meta("Empty"), files: [] },
];

const read = (bytes: Uint8Array): ZipRead => {
  const r = readZip(bytes);
  if (!r.ok) throw new Error(r.message);
  return r;
};
const backupOf = (bytes: Uint8Array) => {
  const b = readBackup(read(bytes));
  if (b === null || "ok" in b) throw new Error(JSON.stringify(b));
  return b;
};

describe("readBackup", () => {
  it("F-406 IO-04: zipBackup then readZip then readBackup returns every project, its meta and its files", () => {
    const b = backupOf(zipBackup(projects, { now: NOW }).bytes);
    expect(b.projects.map((p) => p.entry.name)).toEqual([
      "One",
      "Two",
      "Empty",
    ]);
    expect(b.projects[0]?.entry).toEqual({
      folder: "One",
      ...projects[0]?.meta,
    });
    expect(b.projects[0]?.files).toEqual(
      [...(projects[0]?.files ?? [])].sort((x, y) =>
        x.path < y.path ? -1 : 1,
      ),
    );
    expect(b.projects[1]?.files).toEqual([{ path: "a/b.nf", text: "b\n" }]);
    expect(b.projects[2]?.files).toEqual([]);
    expect(b.unlisted).toEqual([]);
  });

  it("F-406 IO-11: a backup re-zipped under one top folder still reads", () => {
    const inner = read(zipBackup(projects, { now: NOW }).bytes);
    const files: Record<string, string> = {};
    for (const c of inner.candidates) files[`wrapper/${c.path}`] = c.text ?? "";
    const b = backupOf(zipOf(files));
    expect(b.projects).toHaveLength(3);
    expect(b.projects[1]?.files).toEqual([{ path: "a/b.nf", text: "b\n" }]);
  });

  it("F-406 F-403 note: the ignore list isn't applied: results/x.txt and work/a are restored", () => {
    const b = backupOf(
      zipBackup(
        [
          {
            meta: meta("P"),
            files: [
              { path: "results/x.txt", text: "r" },
              { path: "work/a", text: "w" },
              { path: ".git/config", text: "g" },
            ],
          },
        ],
        { now: NOW },
      ).bytes,
    );
    expect(b.projects[0]?.files.map((f) => f.path)).toEqual([
      ".git/config",
      "results/x.txt",
      "work/a",
    ]);
    expect(b.projects[0]?.skipped).toEqual([]);
  });

  it("F-406 F-407 IO-04: a backup round-trips a png byte for byte", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 254, 1]);
    const b = backupOf(
      zipBackup(
        [
          {
            meta: meta("P"),
            files: [
              { path: "main.nf", text: "x" },
              { path: "assets/logo.png", bytes: png },
            ],
          },
        ],
        { now: NOW },
      ).bytes,
    );
    expect(b.projects[0]?.files).toEqual([
      { path: "assets/logo.png", bytes: png },
      { path: "main.nf", text: "x" },
    ]);
    expect(b.projects[0]?.skipped).toEqual([]);
  });

  it("F-406 F-407 IO-12: a binary file over the 10 MB cap is skipped and listed under its project", () => {
    const b = backupOf(
      zipBackup(
        [
          {
            meta: meta("P"),
            files: [
              {
                path: "huge.png",
                bytes: new Uint8Array(IMPORT_LIMITS.maxBinaryFileBytes + 1),
              },
            ],
          },
        ],
        { now: NOW },
      ).bytes,
    );
    expect(b.projects[0]?.skipped.map((g) => [g.reason, g.paths])).toEqual([
      ["binary-too-large", ["huge.png"]],
    ]);
  });

  it("F-406 IO-12 ADR-0089: over-1-MB text is skipped and listed under its project, and binary files are kept", () => {
    const b = backupOf(
      zipBackup(
        [
          {
            meta: meta("P"),
            files: [
              { path: "ok.nf", text: "x" },
              { path: "bin.dat", text: "a\u0000b" },
              {
                path: "big.txt",
                text: "x".repeat(IMPORT_LIMITS.maxTextFileBytes + 1),
              },
            ],
          },
        ],
        { now: NOW },
      ).bytes,
    );
    expect(b.projects[0]?.files).toEqual([
      { path: "bin.dat", bytes: new TextEncoder().encode("a\u0000b") },
      { path: "ok.nf", text: "x" },
    ]);
    expect(b.projects[0]?.skipped.map((g) => [g.reason, g.paths])).toEqual([
      ["too-large", ["big.txt"]],
    ]);
  });

  it("F-406 IO-12: a backup over 20,000 entries is refused like any zip", () => {
    const files = Array.from({ length: IMPORT_LIMITS.maxEntries }, (_, i) => ({
      path: `f${i}`,
      text: "",
    }));
    const { bytes } = zipBackup([{ meta: meta("Big"), files }], { now: NOW });
    const r = readZip(bytes);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("too-many-entries");
  });

  it("F-406: files outside listed folders are listed as unlisted and not restored", () => {
    const inner = read(zipBackup(projects, { now: NOW }).bytes);
    const files: Record<string, string> = {
      "other/x.nf": "x",
      "stray.txt": "s",
    };
    for (const c of inner.candidates) files[c.path] = c.text ?? "";
    const b = backupOf(zipOf(files));
    expect(b.unlisted).toEqual(["other/x.nf", "stray.txt"]);
    expect(b.projects.flatMap((p) => p.files.map((f) => f.path))).not.toContain(
      "stray.txt",
    );
  });

  it("F-406: an ordinary project zip returns null", () => {
    expect(readBackup(read(zipOf({ "main.nf": "workflow {}\n" })))).toBeNull();
    expect(
      readBackup(read(zipOf({ [BACKUP_MANIFEST]: "not json" }))),
    ).toBeNull();
  });

  it("F-406 forward compatibility: a newer version or a damaged manifest is a refusal", () => {
    const newer = zipOf({
      [BACKUP_MANIFEST]: JSON.stringify({
        format: "nf-builder-backup",
        version: 2,
      }),
    });
    expect(readBackup(read(newer))).toMatchObject({
      ok: false,
      code: "newer-backup",
    });
    const damaged = zipOf({
      [BACKUP_MANIFEST]: JSON.stringify({
        format: "nf-builder-backup",
        version: 1,
        projects: [{ folder: "a/b" }],
      }),
    });
    expect(readBackup(read(damaged))).toMatchObject({
      ok: false,
      code: "damaged-backup",
    });
  });

  it("F-406 IO-12: a manifest over 1 MB is refused as damaged, not staged as a project zip", () => {
    const big = zipOf({
      [BACKUP_MANIFEST]: " ".repeat(IMPORT_LIMITS.maxTextFileBytes + 1),
    });
    expect(readBackup(read(big))).toMatchObject({
      ok: false,
      code: "damaged-backup",
    });
  });

  it("F-408 step 3 IO-04: a GitHub project's baseline round-trips through zipBackup and readBackup; the manifest version stays 1", () => {
    const sha = "b".repeat(40);
    const baseline = [{ path: "main.nf", sha, mode: "100644" as const }];
    const bytes = zipBackup(
      [
        {
          meta: meta("Gh", {
            source: { kind: "github", repo: "o/n", ref: "main", sha },
            baseline,
          }),
          files: [{ path: "main.nf", text: "x\n" }],
        },
      ],
      { now: NOW },
    ).bytes;
    const b = backupOf(bytes);
    expect(b.manifest.version).toBe(1);
    expect(b.projects[0]?.entry.baseline).toEqual(baseline);
  });
});
