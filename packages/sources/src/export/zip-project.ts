import { type Zippable, zipSync } from "fflate";
import { newFileMode } from "../baseline/baseline.ts";

/** A text file, or a binary one written unchanged (F-407, ADR 0089). */
export type ExportEntry =
  | { readonly path: string; readonly text: string; readonly bytes?: undefined }
  | {
      readonly path: string;
      readonly text?: undefined;
      readonly bytes: Uint8Array;
    };

export interface ZipProjectOptions {
  /** The one folder every entry sits under, so re-import (IO-11) strips exactly it. */
  readonly folder: string;
}

const EXECUTABLE = 0o100755;
const PLAIN = 0o100644;

/**
 * The Unix mode of an exported file (ADR 0057): files under the root `bin/` are executable, and so are
 * module binaries in `resources/usr/bin/`. "Only executable scripts in resources/usr/bin/ are made
 * accessible to the process script", checked at
 * https://docs.seqera.io/nextflow/modules/developing-modules (module binaries).
 */
export function exportMode(path: string): number {
  return newFileMode(path) === "100755" ? EXECUTABLE : PLAIN;
}

/** Adds each file under `folder`, text as UTF-8 and binary files unchanged, with its Unix mode; shared by single exports and backups (ADR 0062). */
export function addEntries(
  zippable: Zippable,
  folder: string,
  files: readonly ExportEntry[],
  mtime: number,
): void {
  const encoder = new TextEncoder();
  for (const file of files) {
    zippable[`${folder}/${file.path}`] = [
      file.bytes ?? encoder.encode(file.text),
      { os: 3, attrs: exportMode(file.path) << 16, mtime },
    ];
  }
}

/** A zip of the project's files, text as UTF-8 and binary ones unchanged, under one folder, UTF-8 names, no folder entries (F-404, IO-20). */
export function zipProject(
  files: readonly ExportEntry[],
  options: ZipProjectOptions,
): Uint8Array {
  const zippable: Zippable = {};
  addEntries(zippable, options.folder, files, Date.now());
  return zipSync(zippable);
}
