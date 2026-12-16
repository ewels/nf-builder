import { describe, expect, it } from "vitest";
import {
  BACKUP_MANIFEST,
  backupFileName,
  backupFolders,
  parseBackupManifest,
  validSource,
} from "../../src/backup/format";

const NOW = 1_700_000_000_000;
const sha = "a".repeat(40);
const project = (extra: Record<string, unknown> = {}) => ({
  folder: "Hello world",
  id: "p1",
  name: "Hello world",
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 2,
  openedAt: 3,
  ...extra,
});
const manifest = (
  extra: Record<string, unknown> = {},
  projects = [project()],
) =>
  JSON.stringify({
    format: "nf-builder-backup",
    version: 1,
    createdAt: "2026-11-28T10:00:00.000Z",
    projects,
    ...extra,
  });

describe("backup format", () => {
  it("F-406 IO-04: backupFolders slugs names and de-duplicates case-insensitively (A, a, A give A, a-2, A-3)", () => {
    expect(backupFolders(["A", "a", "A"])).toEqual(["A", "a-2", "A-3"]);
    expect(backupFolders(["Hello world", "a/b"])).toEqual([
      "Hello world",
      "a-b",
    ]);
    expect(backupFolders(["x", "x-2", "x"])).toEqual(["x", "x-2", "x-3"]);
  });

  it("F-406 IO-04: a project named __proto__ gets a folder the reader accepts", () => {
    const [folder] = backupFolders(["__proto__"]);
    expect(folder).toBe("__proto__-project");
    const result = parseBackupManifest(
      manifest({}, [project({ folder })]),
      NOW,
    );
    expect(result.kind).toBe("backup");
  });

  it("F-406 IO-04: no folder equals the manifest's name in any case", () => {
    const folders = backupFolders([BACKUP_MANIFEST, "NF-Builder-Backup.JSON"]);
    for (const f of folders)
      expect(f.toLowerCase()).not.toBe(BACKUP_MANIFEST.toLowerCase());
    expect(new Set(folders.map((f) => f.toLowerCase())).size).toBe(2);
  });

  it("F-406 IO-04: backupFileName is nf-builder-backup-YYYY-MM-DD.zip", () => {
    expect(backupFileName(new Date(2026, 10, 8, 23, 59))).toBe(
      "nf-builder-backup-2026-11-08.zip",
    );
  });

  it("F-406 forward compatibility: a v1 manifest with unknown fields at every level parses and ignores them", () => {
    const text = manifest({ extra: { a: 1 } }, [
      project({
        colour: "red",
        source: { kind: "zip", name: "x.zip", more: 1 },
      }),
    ]);
    const result = parseBackupManifest(text, NOW);
    if (result.kind !== "backup") throw new Error(result.kind);
    expect(result.manifest.projects).toEqual([
      {
        ...project(),
        source: { kind: "zip", name: "x.zip" },
      },
    ]);
    expect(result.droppedSources).toEqual([]);
    expect(JSON.stringify(result.manifest)).not.toContain("colour");
  });

  it("F-406 forward compatibility: version 2 is newer; version 0, a string or a missing version is damaged", () => {
    expect(parseBackupManifest(manifest({ version: 2 }), NOW)).toEqual({
      kind: "newer",
    });
    expect(
      parseBackupManifest(manifest({ version: 7, projects: "?" }), NOW),
    ).toMatchObject({ kind: "newer" });
    for (const version of [0, "1", 1.5, -1, null])
      expect(parseBackupManifest(manifest({ version }), NOW).kind).toBe(
        "damaged",
      );
    const { version: _v, ...rest } = JSON.parse(manifest());
    expect(parseBackupManifest(JSON.stringify(rest), NOW).kind).toBe("damaged");
  });

  it("F-406: other JSON, another format, or non-JSON is not-backup", () => {
    for (const text of [
      "not json",
      "[]",
      "null",
      '"x"',
      "{}",
      JSON.stringify({ format: "other", version: 1 }),
    ])
      expect(parseBackupManifest(text, NOW)).toEqual({ kind: "not-backup" });
  });

  it("F-406 ADR-0057: an unknown source kind or a bad sha is dropped and listed; a valid github and zip source (with and without sha256) are kept", () => {
    const projects = [
      project({ folder: "a", source: { kind: "svn", url: "x" } }),
      project({
        folder: "b",
        source: { kind: "github", repo: "o/r", ref: null, sha: "xyz" },
      }),
      project({
        folder: "c",
        source: { kind: "github", repo: "o/r", ref: "main", sha },
      }),
      project({
        folder: "d",
        source: { kind: "github", repo: "o/r", ref: null, sha },
      }),
      project({ folder: "e", source: { kind: "zip", name: "x.zip" } }),
      project({
        folder: "f",
        source: { kind: "zip", name: "x.zip", sha256: "b".repeat(64) },
      }),
      project({
        folder: "g",
        source: { kind: "zip", name: "x.zip", sha256: "nope" },
      }),
    ];
    const result = parseBackupManifest(manifest({}, projects), NOW);
    if (result.kind !== "backup") throw new Error(result.kind);
    const sources = result.manifest.projects.map((p) => p.source);
    expect(sources).toEqual([
      undefined,
      undefined,
      { kind: "github", repo: "o/r", ref: "main", sha },
      { kind: "github", repo: "o/r", ref: null, sha },
      { kind: "zip", name: "x.zip" },
      { kind: "zip", name: "x.zip", sha256: "b".repeat(64) },
      undefined,
    ]);
    expect(result.manifest.projects[0]).not.toHaveProperty("source");
    expect(result.droppedSources).toHaveLength(3);
    expect(validSource(null)).toBeNull();
    expect(validSource({ kind: "zip", name: 3 })).toBeNull();
  });

  it("F-409 IO-17: a GitHub source keeps pushed: true, drops other values of it, and reads without it as not pushed", () => {
    expect(
      validSource({ kind: "github", repo: "o/r", ref: "b", sha, pushed: true }),
    ).toEqual({ kind: "github", repo: "o/r", ref: "b", sha, pushed: true });
    for (const pushed of [undefined, false, "yes"])
      expect(
        validSource({ kind: "github", repo: "o/r", ref: "b", sha, pushed }),
      ).toEqual({ kind: "github", repo: "o/r", ref: "b", sha });
    const result = parseBackupManifest(
      manifest({}, [
        project({
          source: { kind: "github", repo: "o/r", ref: "b", sha, pushed: true },
        }),
      ]),
      NOW,
    );
    if (result.kind !== "backup") throw new Error(result.kind);
    expect(result.manifest.projects[0]?.source).toEqual({
      kind: "github",
      repo: "o/r",
      ref: "b",
      sha,
      pushed: true,
    });
  });

  it("F-406: a folder with /, .., a control character, or a case-insensitive duplicate makes the manifest damaged", () => {
    const bad = (folders: string[]) =>
      parseBackupManifest(
        manifest(
          {},
          folders.map((folder) => project({ folder })),
        ),
        NOW,
      ).kind;
    expect(bad(["a/b"])).toBe("damaged");
    expect(bad([".."])).toBe("damaged");
    expect(bad(["a\u0001b"])).toBe("damaged");
    expect(bad([""])).toBe("damaged");
    expect(bad(["a\\b"])).toBe("damaged");
    expect(bad(["A", "a"])).toBe("damaged");
    expect(bad(["A", "b"])).toBe("backup");
  });

  it("F-406: missing or non-finite times become the restore time, and a missing name stays empty for the caller to normalise", () => {
    const result = parseBackupManifest(
      manifest({}, [
        project({
          createdAt: "x",
          updatedAt: null,
          openedAt: undefined,
          name: 5,
        }),
      ]),
      NOW,
    );
    if (result.kind !== "backup") throw new Error(result.kind);
    expect(result.manifest.projects[0]).toMatchObject({
      createdAt: NOW,
      updatedAt: NOW,
      openedAt: NOW,
      name: "",
    });
  });

  it("F-408 IO-04: a valid baseline on a GitHub project is kept; an invalid one, or one on a zip or sourceless project, is dropped and the project stays", () => {
    const gh = { kind: "github", repo: "o/n", ref: null, sha };
    const baseline = [{ path: "a.nf", sha, mode: "100644" }];
    const parse = (extra: Record<string, unknown>) => {
      const r = parseBackupManifest(manifest({}, [project(extra)]), NOW);
      if (r.kind !== "backup") throw new Error(r.kind);
      return r;
    };
    expect(
      parse({ source: gh, baseline }).manifest.projects[0]?.baseline,
    ).toEqual(baseline);
    for (const extra of [
      { source: gh, baseline: [{ path: "../x", sha, mode: "100644" }] },
      { source: gh, baseline: "x" },
      { source: { kind: "zip", name: "x.zip" }, baseline },
      { baseline },
    ]) {
      const r = parse(extra);
      expect(r.manifest.projects).toHaveLength(1);
      expect(r.manifest.projects[0]).not.toHaveProperty("baseline");
      expect(r.droppedSources).toEqual([]);
    }
  });

  it("F-408 IO-04 F-406: a version 1 manifest without baselines reads as before", () => {
    const r = parseBackupManifest(
      manifest({}, [
        project({ source: { kind: "github", repo: "o/n", ref: "main", sha } }),
      ]),
      NOW,
    );
    if (r.kind !== "backup") throw new Error(r.kind);
    expect(r.manifest.version).toBe(1);
    expect(r.manifest.projects[0]).not.toHaveProperty("baseline");
  });
});
