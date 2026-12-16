// The GitHub baseline (F-408, IO-16, ADR 0113, ADR 0117): blob SHAs of what was imported, and the change list against them.
// Worker-safe: no import of `github/`.
import { entryPath } from "../import/paths.ts";
import { sha1Hex } from "./sha1.ts";

/** A file's git mode at the baseline commit. Import skips symlinks and submodules, so only regular files appear. */
export type BaselineMode = "100644" | "100755";
export interface BaselineEntry {
  readonly path: string;
  readonly sha: string;
  readonly mode: BaselineMode;
}
/** One file of a push (F-409): its contents, the local git blob SHA-1 and the mode to write it with. */
export interface PushFile {
  readonly path: string;
  readonly mode: BaselineMode;
  readonly sha: string;
  readonly text?: string;
  readonly bytes?: Uint8Array;
}
export interface ManagedChange {
  readonly path: string;
  readonly change: "added" | "modified" | "deleted";
}
/** Paths sorted by code unit. `managed` holds `.nf-builder/` paths (the layout sidecar): pushed, but not counted (ADR 0117 point 1). */
export interface ChangeList {
  readonly added: readonly string[];
  readonly modified: readonly string[];
  readonly deleted: readonly string[];
  readonly managed: readonly ManagedChange[];
}

const MANAGED_PREFIX = ".nf-builder/";
const SHA1 = /^[0-9a-f]{40}$/;
const encoder = new TextEncoder();

export const isManagedBaselinePath = (path: string): boolean =>
  path.startsWith(MANAGED_PREFIX);

/** The bytes a stored file stands for: `bytes` unchanged, else the text as UTF-8, exactly as export writes it. */
export function storedBytes(file: {
  readonly text?: string;
  readonly bytes?: Uint8Array;
}): Uint8Array {
  return file.bytes ?? encoder.encode(file.text ?? "");
}

/** Git blob SHA-1: sha1("blob <len>\0" + bytes). Uses crypto.subtle when present, else `sha1Hex`. */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const head = encoder.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) return sha1Hex(all);
  const digest = new Uint8Array(await subtle.digest("SHA-1", all));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

const byUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** added: not in the baseline; modified: SHA differs; deleted: in the baseline, not in `files`. */
export function diffBaseline(
  files: ReadonlyMap<string, string>,
  baseline: readonly BaselineEntry[],
): ChangeList {
  const base = new Map(baseline.map((e) => [e.path, e.sha]));
  const added: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  const managed: ManagedChange[] = [];
  const note = (path: string, change: ManagedChange["change"]): void => {
    if (isManagedBaselinePath(path)) managed.push({ path, change });
    else if (change === "added") added.push(path);
    else if (change === "modified") modified.push(path);
    else deleted.push(path);
  };
  for (const [path, sha] of files) {
    const was = base.get(path);
    if (was === undefined) note(path, "added");
    else if (was !== sha) note(path, "modified");
  }
  for (const path of base.keys()) if (!files.has(path)) note(path, "deleted");
  return {
    added: added.sort(byUnit),
    modified: modified.sort(byUnit),
    deleted: deleted.sort(byUnit),
    managed: managed.sort((a, b) => byUnit(a.path, b.path)),
  };
}

/** Counted changes: added + modified + deleted, never `managed`. */
export const changeCount = (list: ChangeList): number =>
  list.added.length + list.modified.length + list.deleted.length;

/** Baseline entries for the stored paths, from the tree listing's blob entries. */
export function baselineFromTree(
  entries: readonly {
    readonly path: string;
    readonly type: string;
    readonly sha: string;
    readonly mode: string;
  }[],
  paths: Iterable<string>,
): BaselineEntry[] {
  const wanted = new Set(paths);
  const out: BaselineEntry[] = [];
  for (const e of entries) {
    if (e.type !== "blob" || !wanted.has(e.path)) continue;
    const mode = modeOf(e.mode);
    if (mode !== null) out.push({ path: e.path, sha: e.sha, mode });
  }
  return out;
}

const modeOf = (mode: unknown): BaselineMode | null =>
  mode === "100644" || mode === "100755" ? mode : null;

/** The mode of a file new to the baseline: executable under `bin/` and `resources/usr/bin/` (ADR 0057, ADR 0117 point 2). */
export function newFileMode(path: string): BaselineMode {
  return path.startsWith("bin/") || /(^|\/)resources\/usr\/bin\//.test(path)
    ? "100755"
    : "100644";
}

/** Entries with a safe path, a 40-hex SHA and a known mode, unique by path; null when any entry fails. */
export function validBaseline(value: unknown): BaselineEntry[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: BaselineEntry[] = [];
  for (const raw of value as unknown[]) {
    if (typeof raw !== "object" || raw === null) return null;
    const { path, sha, mode } = raw as Record<string, unknown>;
    if (typeof path !== "string" || typeof sha !== "string") return null;
    const parsed = entryPath(path);
    if (parsed.kind !== "file" || parsed.path !== path) return null;
    if (!SHA1.test(sha)) return null;
    const m = modeOf(mode);
    if (m === null || seen.has(path)) return null;
    seen.add(path);
    out.push({ path, sha, mode: m });
  }
  return out;
}
