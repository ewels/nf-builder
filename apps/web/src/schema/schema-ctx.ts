// What the schema form's components share (F-602): the form being shown, the tab's session state and the one way a change
// leaves them, as the next whole form for one `UpdateSchema`.
import type { Diagnostic, SchemaForm } from "@nf-builder/engine";

export interface SchemaCtx {
  /** `rows`: a samplesheet schema, whose columns are the one group of `form` (F-603). */
  readonly mode: "params" | "rows";
  readonly form: SchemaForm;
  /** Params mode: param to the samplesheet schema it names. */
  readonly samplesheets: Readonly<Record<string, string>>;
  /** Rows mode: column to its nf-schema `meta` names, read-only (F-715). */
  readonly meta: Readonly<Record<string, readonly string[]>>;
  readonly onOpenSheet: (path: string) => void;
  /** False while the file has errors or the form has no handlers: every field is read-only. */
  readonly editable: boolean;
  readonly selected: string | null;
  /** The names of the params whose editor is open. */
  readonly expanded: readonly string[];
  readonly focus: { readonly name: string; readonly field: string } | null;
  /** The schema file's diagnostics on a param's entry, for its badges. */
  readonly badges: (name: string) => readonly Diagnostic[];
  readonly onSelect: (name: string | null) => void;
  readonly onToggle: (name: string) => void;
  readonly onApply: (form: SchemaForm, label: string) => void;
  readonly onFocused: () => void;
}

/** The drag payloads: the page's own types, so a drag from elsewhere is never taken for a move. */
export const PARAM_DRAG = "application/x-nf-schema-param";
export const GROUP_DRAG = "application/x-nf-schema-group";

export const UNGROUPED_TITLE = "Ungrouped parameters";
