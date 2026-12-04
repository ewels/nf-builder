import { parseIgnore } from "../import/ignore.ts";
import { refuse } from "../import/messages.ts";
import { selectFiles, summarise } from "../import/select.ts";
import type {
  ImportCandidate,
  ImportedFile,
  ImportRefusal,
  SkipGroup,
} from "../import/types.ts";
import type { ZipRead } from "../zip/read-zip.ts";
import {
  BACKUP_MANIFEST,
  type BackupManifest,
  type BackupProject,
  parseBackupManifest,
} from "./format.ts";

export interface RestoredProject {
  readonly entry: BackupProject;
  readonly files: readonly ImportedFile[];
  /** Files left out under IO-12 (binary, over 1 MB, unsafe or repeated paths). */
  readonly skipped: readonly SkipGroup[];
}

export interface BackupRead {
  readonly manifest: BackupManifest;
  readonly projects: readonly RestoredProject[];
  /** Paths the manifest doesn't account for: not stored. */
  readonly unlisted: readonly string[];
  readonly droppedSources: readonly string[];
}

/**
 * Reads a zip as a backup (F-406, IO-04): null when it isn't one. The limits and text check were applied by `readZip`;
 * the ignore list is not applied (F-403 note).
 */
export function readBackup(read: ZipRead): BackupRead | ImportRefusal | null {
  const manifestFile = read.candidates.find((c) => c.path === BACKUP_MANIFEST);
  if (manifestFile === undefined) return null;
  // present but too large or not text: it can't be read as a manifest
  if (manifestFile.text === null) return refuse("damaged-backup");
  const parsed = parseBackupManifest(manifestFile.text);
  if (parsed.kind === "not-backup") return null;
  if (parsed.kind === "newer") return refuse("newer-backup");
  if (parsed.kind === "damaged") return refuse("damaged-backup");

  const byFolder = new Map<string, ImportCandidate[]>();
  for (const project of parsed.manifest.projects)
    byFolder.set(project.folder, []);
  const unlisted: string[] = [];
  for (const c of read.candidates) {
    if (c === manifestFile) continue;
    const slash = c.path.indexOf("/");
    const members =
      slash < 0 ? undefined : byFolder.get(c.path.slice(0, slash));
    if (members === undefined) unlisted.push(c.path);
    else members.push({ ...c, path: c.path.slice(slash + 1) });
  }

  const none = parseIgnore("");
  const projects = parsed.manifest.projects.map((entry): RestoredProject => {
    const candidates = byFolder.get(entry.folder) ?? [];
    const summary = summarise({
      source: entry.folder,
      stripped: null,
      candidates,
      ignore: "",
    });
    return {
      entry,
      files: selectFiles(candidates, none),
      skipped: summary.skipped,
    };
  });
  return {
    manifest: parsed.manifest,
    projects,
    unlisted: unlisted.sort(),
    droppedSources: parsed.droppedSources,
  };
}
