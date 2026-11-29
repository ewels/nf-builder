// Where a documentation suggestion's action goes (F-312, LA-54, ADR 0079): the Configure field of a typed process or a
// named workflow, addressed by its declaration (F-316), else the finding in the code (the entry workflow, a legacy
// process until F-306, a schema).
import type {
  Diagnostic,
  FormAddress,
  FormField,
  Range,
} from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import { problemKey } from "./sections";

export type DocumentationTarget =
  | {
      readonly kind: "popup";
      readonly at: FormAddress;
      readonly field: FormField;
    }
  | { readonly kind: "code"; readonly path: string; readonly range: Range };

const START: Range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};

/**
 * The target of a finding's action; null for a finding with none. The declaration has a form when it is a typed
 * process or a named workflow (what `formAt` reads): it opens in the popup, called or not. Anything else is shown in
 * the code: at the finding, or at the start of the file when the action points at another file (a schema).
 */
export function documentationTarget(
  d: Diagnostic,
  model: ProjectModel,
): DocumentationTarget | null {
  const { open } = d;
  if (open === undefined) return null;
  const declaration = model
    .file(open.path)
    ?.declarations.get(open.declaration)?.declaration;
  const form =
    declaration !== undefined &&
    open.declaration !== "" &&
    ((declaration.kind === "Process" && declaration.typed) ||
      declaration.kind === "Workflow");
  if (form)
    return {
      kind: "popup",
      at: { kind: "declaration", path: open.path, name: open.declaration },
      field: open.field,
    };
  return {
    kind: "code",
    path: open.path,
    range: open.path === d.path ? d.range : START,
  };
}

/** The targets of the diagnostics that have an action, by `problemKey` (F-312): the page words each action from its target. */
export function documentationTargets(
  diagnostics: readonly Diagnostic[],
  model: ProjectModel,
): Readonly<Record<string, DocumentationTarget>> {
  const out: Record<string, DocumentationTarget> = {};
  for (const d of diagnostics) {
    const target = documentationTarget(d, model);
    if (target !== null) out[problemKey(d)] = target;
  }
  return out;
}
