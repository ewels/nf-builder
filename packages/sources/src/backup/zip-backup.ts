import { type Zippable, zipSync } from "fflate";
import {
  addEntries,
  type ExportEntry,
  exportMode,
} from "../export/zip-project.ts";
import {
  BACKUP_FORMAT,
  BACKUP_MANIFEST,
  BACKUP_VERSION,
  type BackupManifest,
  type BackupProject,
  backupFolders,
} from "./format.ts";

export interface BackupInput {
  readonly meta: Omit<BackupProject, "folder">;
  readonly files: readonly ExportEntry[];
}

/**
 * The backup zip (F-406, IO-04): the manifest at the root, and each project's files under its own folder, byte for
 * byte. `files` counts the zip's entries, the manifest included.
 */
export function zipBackup(
  projects: readonly BackupInput[],
  options: { readonly now: Date },
): { bytes: Uint8Array; files: number } {
  const mtime = options.now.getTime();
  const folders = backupFolders(projects.map((p) => p.meta.name));
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: options.now.toISOString(),
    projects: projects.map((p, i) => ({
      folder: folders[i] as string,
      ...p.meta,
    })),
  };
  const zippable: Zippable = {
    [BACKUP_MANIFEST]: [
      new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`),
      { os: 3, attrs: exportMode(BACKUP_MANIFEST) << 16, mtime },
    ],
  };
  let files = 1;
  projects.forEach((p, i) => {
    addEntries(zippable, folders[i] as string, p.files, mtime);
    files += p.files.length;
  });
  return { bytes: zipSync(zippable), files };
}
