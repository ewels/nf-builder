// Where a documentation suggestion's "Describe…" action goes (F-312, LA-54, ADR 0079): the Configure field of the first
// call of a typed process, else the finding in the code, until workflows and legacy processes have forms (F-316, F-306).
import type {
  Diagnostic,
  FormField,
  Projection,
  Range,
  WorkflowRef,
} from "@nf-builder/lang-core";
import { popupTarget } from "../form/popup-target";
import { problemKey } from "./sections";

export type DocumentationTarget =
  | {
      readonly kind: "popup";
      readonly tab: WorkflowRef;
      readonly node: string;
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
 * The target of a finding's action; null for a finding with none. A call's callee is matched by path and name; a typed process opens in the popup of
 * its first call (in the projections' order), anything else is shown in the code: at the finding, or at the start of
 * the file when the action points at another file (a schema).
 */
export function documentationTarget(
  d: Diagnostic,
  projections: readonly Projection[],
): DocumentationTarget | null {
  const { open } = d;
  if (open === undefined) return null;
  for (const projection of projections)
    for (const node of projection.nodes)
      if (
        node.kind === "call" &&
        node.callee.path === open.path &&
        (node.callee.declared ?? node.callee.name) === open.declaration &&
        popupTarget(node).kind === "typedProcess"
      )
        return {
          kind: "popup",
          tab: projection.workflow,
          node: node.id,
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
  projections: () => readonly Projection[],
): Readonly<Record<string, DocumentationTarget>> {
  const out: Record<string, DocumentationTarget> = {};
  let all: readonly Projection[] | undefined;
  for (const d of diagnostics) {
    if (d.open === undefined) continue;
    all ??= projections();
    const target = documentationTarget(d, all);
    if (target !== null) out[problemKey(d)] = target;
  }
  return out;
}
