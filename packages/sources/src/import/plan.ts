import { binaryByName } from "./binary.ts";
import { parseIgnore } from "./ignore.ts";
import { IMPORT_LIMITS } from "./limits.ts";
import { entryPath } from "./paths.ts";
import { selectFiles, summarise } from "./select.ts";
import type {
  FixedSkipReason,
  ImportCandidate,
  ImportSummary,
} from "./types.ts";

/** An entry of a listing, before any content is downloaded (F-401). */
export interface PlanCandidate {
  readonly path: string;
  readonly size: number | null;
  readonly kind: "file" | "symlink" | "submodule";
  /** Git blob SHA, set for tree entries; unset for zip candidates (ADR 0117). */
  readonly sha?: string;
}

export interface PlannedFile {
  readonly path: string;
  readonly size: number;
  readonly sha?: string;
}

export interface LimitBreach {
  readonly limit: "files" | "total-bytes";
  readonly actual: number;
  readonly max: number;
}

export interface ImportPlan {
  readonly files: readonly PlannedFile[];
  readonly summary: ImportSummary;
  readonly breaches: readonly LimitBreach[];
  readonly hasNextflow: boolean;
}

function reasonOf(c: PlanCandidate): FixedSkipReason | null {
  const path = entryPath(c.path);
  if (path.kind === "unsafe") return "unsafe-path";
  if (c.kind !== "file") return "unsupported";
  const size = c.size ?? 0;
  // binary by name is downloaded up to the binary cap (ADR 0089); anything else is held to the text cap
  if (binaryByName(c.path))
    return size > IMPORT_LIMITS.maxBinaryFileBytes ? "binary-too-large" : null;
  return size > IMPORT_LIMITS.maxTextFileBytes ? "too-large" : null;
}

/**
 * What to download from a listing: the same skip rules and ignore list as the zip route, decided by name and size.
 * Content checks (NUL, invalid UTF-8) come after download. `text: ""` marks "not downloaded yet" for selection.
 */
export function planImport(
  candidates: readonly PlanCandidate[],
  ignore: string,
  source = "",
): ImportPlan {
  const mapped: ImportCandidate[] = candidates.map((c) => {
    const reason = reasonOf(c);
    return {
      path: c.path,
      size: c.size ?? 0,
      text: reason === null ? "" : null,
      reason,
    };
  });
  const list = summarise({
    source,
    stripped: null,
    candidates: mapped,
    ignore,
  });
  const sizes = new Map(mapped.map((c) => [c.path, c.size]));
  const shas = new Map(candidates.map((c) => [c.path, c.sha]));
  const files = selectFiles(mapped, parseIgnore(ignore)).map(
    (f): PlannedFile => {
      const sha = shas.get(f.path);
      return {
        path: f.path,
        size: sizes.get(f.path) ?? 0,
        ...(sha === undefined ? {} : { sha }),
      };
    },
  );
  const breaches: LimitBreach[] = [];
  if (list.files > IMPORT_LIMITS.maxEntries)
    breaches.push({
      limit: "files",
      actual: list.files,
      max: IMPORT_LIMITS.maxEntries,
    });
  if (list.bytes > IMPORT_LIMITS.maxTotalBytes)
    breaches.push({
      limit: "total-bytes",
      actual: list.bytes,
      max: IMPORT_LIMITS.maxTotalBytes,
    });
  return {
    files,
    summary: list,
    breaches,
    hasNextflow: files.some((f) => f.path.endsWith(".nf")),
  };
}
