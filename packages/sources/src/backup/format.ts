// The backup zip's manifest, version 1 (F-406, IO-04, ADR 0087): names, folder rules and the reader for the manifest text.
// A GitHub project may carry an optional `baseline` (F-408, ADR 0118 point 9): older readers ignore it, so the version stays 1.
import { type BaselineEntry, validBaseline } from "../baseline/baseline.ts";
import { exportSlug } from "../export/name.ts";
import { entryPath } from "../import/paths.ts";

export const BACKUP_MANIFEST = "nf-builder-backup.json";
export const BACKUP_FORMAT = "nf-builder-backup";
export const BACKUP_VERSION = 1;

/** Where an imported project came from (IO-13, ADR 0057). */
export type GithubSource = {
  readonly kind: "github";
  /** `owner/name` as entered. */
  readonly repo: string;
  /** Null: the default branch. */
  readonly ref: string | null;
  /** The resolved 40-character commit SHA. */
  readonly sha: string;
  /** True once nf-builder has pushed this project (F-409); absent on an import and in older records. */
  readonly pushed?: boolean;
};

export type ProjectSource =
  | GithubSource
  | {
      readonly kind: "zip";
      /** The file name. */
      readonly name: string;
      /** Hex SHA-256 of the zip; absent where `crypto.subtle` isn't available (insecure contexts, ADR 0044). */
      readonly sha256?: string;
    };

export interface BackupProject {
  /** The project's folder in the zip: one safe path segment. */
  readonly folder: string;
  /** Informational only: restored projects get new ids. */
  readonly id: string;
  readonly name: string;
  readonly languageVersion: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly openedAt: number;
  readonly source?: ProjectSource;
  /** Blob SHAs and modes at `source.sha`; only with a GitHub source (F-408). */
  readonly baseline?: readonly BaselineEntry[];
}

export interface BackupManifest {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: number;
  readonly createdAt: string;
  readonly projects: readonly BackupProject[];
}

export type ManifestParse =
  | {
      readonly kind: "backup";
      readonly manifest: BackupManifest;
      readonly droppedSources: readonly string[];
    }
  | { readonly kind: "not-backup" }
  | { readonly kind: "newer" }
  | { readonly kind: "damaged" };

const MANIFEST_LOWER = BACKUP_MANIFEST.toLowerCase();
const SHA1 = /^[0-9a-f]{40}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;

/** One folder per project: the slug of its name, unique in any case, and never the manifest's own name. */
export function backupFolders(names: readonly string[]): string[] {
  const used = new Set<string>([MANIFEST_LOWER]);
  return names.map((name) => {
    const base = exportSlug(name);
    let folder = base;
    for (let n = 2; used.has(folder.toLowerCase()); n += 1)
      folder = `${base}-${n}`;
    used.add(folder.toLowerCase());
    return folder;
  });
}

export function backupFileName(date: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `nf-builder-backup-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.zip`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A source in one of ADR 0057's shapes, with unknown fields removed, or null. */
export function validSource(value: unknown): ProjectSource | null {
  if (!isRecord(value)) return null;
  if (value.kind === "github") {
    const { repo, ref, sha, pushed } = value;
    if (typeof repo !== "string" || repo === "") return null;
    if (ref !== null && typeof ref !== "string") return null;
    if (typeof sha !== "string" || !SHA1.test(sha)) return null;
    return pushed === true
      ? { kind: "github", repo, ref, sha, pushed }
      : { kind: "github", repo, ref, sha };
  }
  if (value.kind === "zip") {
    const { name, sha256 } = value;
    if (typeof name !== "string") return null;
    if (sha256 === undefined) return { kind: "zip", name };
    if (typeof sha256 !== "string" || !SHA256.test(sha256)) return null;
    return { kind: "zip", name, sha256 };
  }
  return null;
}

function folderOk(folder: unknown): folder is string {
  if (typeof folder !== "string" || folder === "") return false;
  const parsed = entryPath(folder);
  return (
    parsed.kind === "file" &&
    parsed.path === folder &&
    !folder.includes("/") &&
    folder.toLowerCase() !== MANIFEST_LOWER
  );
}

const time = (value: unknown, now: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : now;

/**
 * Reads the manifest text. Unknown fields are ignored at every level; `version` above 1 is `newer`, and anything an
 * older reader would misread bumps it (ADR 0057's rule). Missing times become `now`.
 */
export function parseBackupManifest(
  text: string,
  now: number = Date.now(),
): ManifestParse {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: "not-backup" };
  }
  if (!isRecord(raw) || raw.format !== BACKUP_FORMAT)
    return { kind: "not-backup" };
  const { version } = raw;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return { kind: "damaged" };
  if (version > BACKUP_VERSION) return { kind: "newer" };
  if (!Array.isArray(raw.projects)) return { kind: "damaged" };

  const projects: BackupProject[] = [];
  const droppedSources: string[] = [];
  const folders = new Set<string>();
  for (const entry of raw.projects as unknown[]) {
    if (!isRecord(entry) || !folderOk(entry.folder)) return { kind: "damaged" };
    const key = entry.folder.toLowerCase();
    if (folders.has(key)) return { kind: "damaged" };
    folders.add(key);
    const name = typeof entry.name === "string" ? entry.name : "";
    const project = {
      folder: entry.folder,
      id: typeof entry.id === "string" ? entry.id : "",
      name,
      languageVersion:
        typeof entry.languageVersion === "string" ? entry.languageVersion : "",
      createdAt: time(entry.createdAt, now),
      updatedAt: time(entry.updatedAt, now),
      openedAt: time(entry.openedAt, now),
    };
    if (entry.source === undefined) projects.push(project);
    else {
      const source = validSource(entry.source);
      if (source === null) {
        droppedSources.push(
          `${name === "" ? entry.folder : name}: unrecognised source`,
        );
        projects.push(project);
      } else {
        // An invalid baseline is dropped silently: the project restores without one (the legacy path).
        const baseline =
          source.kind === "github" ? validBaseline(entry.baseline) : null;
        projects.push({
          ...project,
          source,
          ...(baseline === null ? {} : { baseline }),
        });
      }
    }
  }
  return {
    kind: "backup",
    manifest: {
      format: BACKUP_FORMAT,
      version,
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
      projects,
    },
    droppedSources,
  };
}
