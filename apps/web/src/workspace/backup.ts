// Backup helpers for the workspace (F-406, IO-04): what Export all would write, what a staged backup would restore,
// and the projects a restore stores. Pure: the workspace does the reading and writing.
import type { ProjectFile } from "@nf-builder/engine";
import type { BackupProject } from "@nf-builder/sources/export";
import type {
  BackupRead,
  RestoredProject,
  SkipGroup,
} from "@nf-builder/sources/import";
import { normaliseProjectName } from "./project-name";
import type {
  BackupStats,
  BackupSummary,
  ProjectMeta,
  RestoredBackup,
} from "./types";

export const RESTORED_NAME = "Restored project";
const PATHS_MAX = 100;
const encoder = new TextEncoder();

/** A file's size in bytes: its stored bytes, or its text as UTF-8 (ADR 0089). */
const sizeOf = (f: { text?: string; bytes?: Uint8Array }): number =>
  f.bytes ? f.bytes.byteLength : encoder.encode(f.text ?? "").length;

/** A stored project's record for the manifest: the folder is added by the writer. */
export function backupMeta(
  project: ProjectMeta,
): Omit<BackupProject, "folder"> {
  const { id, name, languageVersion, createdAt, updatedAt, openedAt, source } =
    project;
  return {
    id,
    name,
    languageVersion,
    createdAt,
    updatedAt,
    openedAt,
    ...(source === undefined ? {} : { source }),
  };
}

export function backupStatsOf(
  projects: readonly { readonly files: readonly ProjectFile[] }[],
  limits: { readonly maxEntries: number; readonly maxTotalBytes: number },
): BackupStats {
  let files = 1;
  let bytes = 0;
  for (const project of projects) {
    files += project.files.length;
    for (const f of project.files) bytes += sizeOf(f);
  }
  return {
    projects: projects.length,
    files,
    bytes,
    overFiles: files > limits.maxEntries,
    overBytes: bytes > limits.maxTotalBytes,
  };
}

const nameOf = (project: RestoredProject): string =>
  normaliseProjectName(project.entry.name) ?? RESTORED_NAME;

const problemOf = (
  project: RestoredProject,
  installed: readonly string[],
): string | null =>
  installed.includes(project.entry.languageVersion)
    ? null
    : project.entry.languageVersion === ""
      ? "has no Nextflow version"
      : `needs Nextflow ${project.entry.languageVersion}, which this version doesn't have`;

/** Skipped files of several projects as one group per reason; each path starts with its project's name. */
function mergeSkips(
  projects: readonly RestoredProject[],
): readonly SkipGroup[] {
  const groups = new Map<SkipGroup["reason"], SkipGroup>();
  for (const project of projects) {
    const name = nameOf(project);
    for (const g of project.skipped) {
      const have = groups.get(g.reason);
      const paths = g.paths.map((p) => `${name}/${p}`);
      groups.set(
        g.reason,
        have === undefined
          ? { ...g, paths: paths.slice(0, PATHS_MAX) }
          : {
              reason: g.reason,
              count: have.count + g.count,
              bytes: have.bytes + g.bytes,
              paths: [...have.paths, ...paths].slice(0, PATHS_MAX),
            },
      );
    }
  }
  return [...groups.values()];
}

export function summariseBackup(
  read: BackupRead,
  installed: readonly string[],
): BackupSummary {
  return {
    createdAt: read.manifest.createdAt,
    projects: read.projects.map((p) => ({
      name: nameOf(p),
      languageVersion: p.entry.languageVersion,
      files: p.files.length,
      bytes: p.files.reduce((sum, f) => sum + sizeOf(f), 0),
      problem: problemOf(p, installed),
    })),
    skipped: mergeSkips(read.projects),
    unlisted: read.unlisted.length,
    droppedSources: read.droppedSources.length,
  };
}

/** The projects to store, each with a new id and the manifest's times and source, and the ones left out. */
export function planRestore(
  read: BackupRead,
  options: { installed: readonly string[]; newId: () => string },
): {
  readonly list: { meta: ProjectMeta; files: readonly ProjectFile[] }[];
  readonly report: RestoredBackup;
} {
  const list: { meta: ProjectMeta; files: readonly ProjectFile[] }[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const restored: RestoredProject[] = [];
  for (const p of read.projects) {
    const problem = problemOf(p, options.installed);
    if (problem !== null) {
      skipped.push({ name: nameOf(p), reason: problem });
      continue;
    }
    restored.push(p);
    const { entry } = p;
    list.push({
      meta: {
        id: options.newId(),
        name: nameOf(p),
        languageVersion: entry.languageVersion,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        openedAt: entry.openedAt,
        ...(entry.source === undefined ? {} : { source: entry.source }),
      },
      files: p.files,
    });
  }
  return {
    list,
    report: {
      projects: list.map((l) => l.meta),
      skipped,
      files: mergeSkips(restored),
      unlisted: read.unlisted,
      droppedSources: read.droppedSources,
    },
  };
}
