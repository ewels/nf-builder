export type FixedSkipReason =
  | "too-large"
  | "binary-too-large"
  | "binary"
  | "unsafe-path"
  | "duplicate"
  | "unsupported";
export type SkipReason = "ignored" | FixedSkipReason;

export interface ImportCandidate {
  readonly path: string;
  readonly size: number;
  readonly text: string | null;
  /** The content of a binary file that is kept (ADR 0089): `text` is null and `reason` is null. */
  readonly bytes?: Uint8Array;
  readonly reason: FixedSkipReason | null;
}

/** A selected file: text, or the bytes of a binary one (ADR 0089). */
export type ImportedFile =
  | { readonly path: string; readonly text: string; readonly bytes?: undefined }
  | {
      readonly path: string;
      readonly text?: undefined;
      readonly bytes: Uint8Array;
    };

export interface SkipGroup {
  readonly reason: SkipReason;
  readonly count: number;
  readonly bytes: number;
  readonly paths: readonly string[];
}

export interface IgnoreProblem {
  readonly line: number;
  readonly text: string;
  readonly message: string;
}

export interface ImportSummary {
  readonly source: string;
  readonly stripped: string | null;
  readonly files: number;
  readonly bytes: number;
  readonly skipped: readonly SkipGroup[];
  readonly ignore: string;
  readonly ignoreProblems: readonly IgnoreProblem[];
}

export type ImportRefusalCode =
  | "too-big"
  | "too-many-entries"
  | "too-large-uncompressed"
  | "not-zip"
  | "damaged"
  | "too-slow"
  | "too-many-files"
  | "files-too-large"
  | "gone"
  | "newer-backup"
  | "damaged-backup";

export interface ImportRefusal {
  readonly ok: false;
  readonly code: ImportRefusalCode;
  readonly message: string;
}
