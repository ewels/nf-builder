// Decoding downloaded bytes in the worker (F-401, ADR 0057; reused by the pipeline import, F-414, ADR 0128).
import { isManagedPath, type ProjectFile } from "@nf-builder/engine";
import type { ImportFile } from "./types";

/**
 * IO-12 again, then decoding: the worker doesn't trust the main thread's plan. Text keeps its BOM and line endings; a file
 * that isn't text is kept as bytes (ADR 0089), up to 10 MB. Throws an `Error` saying why for too many or too large files,
 * a path that isn't a unique, safe file path, and a binary file under `.nf-builder/`.
 */
export async function decodeDownloads(
  input: readonly ImportFile[],
): Promise<ProjectFile[]> {
  // loaded on first use, so the unzip code stays out of the worker's main chunk (import-stage.ts)
  const { binaryByName, decodeText, entryPath, IMPORT_LIMITS } = await import(
    "@nf-builder/sources/import"
  );
  if (input.length > IMPORT_LIMITS.maxEntries)
    throw new Error("The import has too many files (limit 20,000).");
  let total = 0;
  for (const f of input) {
    if (binaryByName(f.path)) {
      if (f.bytes.byteLength > IMPORT_LIMITS.maxBinaryFileBytes)
        throw new Error(
          `${f.path} is too large (limit 10 MB per binary file).`,
        );
    } else if (f.bytes.byteLength > IMPORT_LIMITS.maxTextFileBytes)
      throw new Error(`${f.path} is too large (limit 1 MB per file).`);
    total += f.bytes.byteLength;
  }
  if (total > IMPORT_LIMITS.maxTotalBytes)
    throw new Error("The import is too large (limit 200 MB in all).");
  const seen = new Set<string>();
  const files: ProjectFile[] = [];
  for (const f of input) {
    if (entryPath(f.path).kind !== "file" || seen.has(f.path))
      throw new Error(`${f.path} is not a unique, safe file path.`);
    seen.add(f.path);
    const data = new Uint8Array(f.bytes);
    const text =
      data.byteLength > IMPORT_LIMITS.maxTextFileBytes
        ? null
        : decodeText(data);
    // not text: kept as bytes (ADR 0089); nf-builder writes `.nf-builder/` itself, as text
    if (text !== null) files.push({ path: f.path, text });
    else if (isManagedPath(f.path))
      throw new Error(
        `${f.path} is a binary file under .nf-builder/, which nf-builder writes itself as text.`,
      );
    else files.push({ path: f.path, bytes: data });
  }
  return files;
}
