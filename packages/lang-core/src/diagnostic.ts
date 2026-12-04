// A diagnostic (AR-05, F-105, F-112). In memory only: plain data that crosses the worker boundary.
import type { Range } from "./ast/range.ts";
import type { FormField } from "./declaration-form.ts";
import type { TextEdit } from "./edit.ts";

export type DiagnosticSeverity = "error" | "warning" | "suggestion";

/** A fix that edits one file's text. Offsets belong to the text that was diagnosed. */
export interface QuickFix {
  readonly title: string;
  /** Project-relative POSIX path of the file to edit. */
  readonly path: string;
  readonly edits: readonly TextEdit[];
}

/**
 * Where a finding is put right, when that is not a text edit (F-312, ADR 0079): the field of a declaration's form, or a
 * schema entry for a parameter. The page words the action from where the engine resolves it.
 */
export interface DescribeAction {
  /** Project-relative POSIX path of the file that holds the declaration (the schema file for a parameter). */
  readonly path: string;
  /** The declaration's name: empty for the entry workflow, the parameter's name for a parameter. */
  readonly declaration: string;
  readonly field: FormField;
}

export interface Diagnostic {
  /** Project-relative POSIX path of the file the diagnostic is in. */
  readonly path: string;
  readonly range: Range;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
  /** A stable identifier, such as `include-target`. */
  readonly code: string;
  readonly fix?: QuickFix;
  /** Where to describe the declaration the finding is about; separate from `fix`, which edits text. */
  readonly open?: DescribeAction;
  /** An action the page offers that is not a text edit: regenerate the metro map (F-607, FI-52). */
  readonly action?: { readonly kind: "regenerateMetroMap" };
}
