// What a double-click on a node opens (F-303, UX-40, UX-42): pure, from the projected node alone. The address says what
// the form edits (F-316).
import type { FormAddress, GraphNode } from "@nf-builder/lang-core";
import { parseNodeKey } from "../projection/keys";

export type PopupTarget =
  | { readonly kind: "form"; readonly at: FormAddress }
  /** A workflow call: double-click and Enter open its tab (ADR 0068); the header's Edit opens the form. */
  | { readonly kind: "workflow"; readonly at: FormAddress }
  | { readonly kind: "unavailable"; readonly reason: string };

const unavailable = (reason: string): PopupTarget => ({
  kind: "unavailable",
  reason,
});

/** Short enough for a tooltip and a toast (F-319): "Code nodes have no Configure form yet." */
const noForm = (kind: string): string =>
  `${kind.charAt(0).toUpperCase()}${kind.slice(1)} nodes have no Configure form yet.`;

/**
 * The popup a node opens: Configure for a call of a modelled process or a named workflow, the entry script's params and
 * output blocks, an operator chain or a channel factory (F-305); else nothing, with the reason why.
 */
export function popupTarget(node: GraphNode): PopupTarget {
  if (node.kind === "params" || node.kind === "output") {
    const key = parseNodeKey(node.id);
    if (key === null || key.workflow !== null)
      return unavailable(
        node.kind === "params"
          ? "Params are declared in the entry script."
          : "Outputs are declared in the entry script.",
      );
    return {
      kind: "form",
      at: {
        kind: node.kind === "params" ? "params" : "outputs",
        path: key.path,
      },
    };
  }
  if (node.kind === "chain" || node.kind === "factory") {
    const key = parseNodeKey(node.id);
    if (key === null) return unavailable(`${node.label} can't be edited here.`);
    return {
      kind: "form",
      at: {
        kind: "statement",
        target: { path: key.path, workflow: key.workflow },
        node: node.id,
      },
    };
  }
  if (node.kind !== "call") return unavailable(noForm(node.kind));
  const { callee } = node;
  if (callee.status === "unresolved" || callee.path === null)
    return unavailable(`${callee.name} isn't found in the project.`);
  if (callee.status === "unparsed")
    return unavailable(
      `${callee.name} has code that doesn't parse. Fix it in the Code tab before editing it here.`,
    );
  const at: FormAddress = {
    kind: "declaration",
    path: callee.path,
    // an include's alias names the call, not the declaration (F-316)
    name: callee.declared ?? callee.name,
  };
  if (callee.kind === "workflow") return { kind: "workflow", at };
  // typed and legacy processes both have a form (F-306); a legacy one stays legacy (UX-45)
  if (callee.kind === "process" && callee.typed !== null)
    return { kind: "form", at };
  return unavailable(noForm(callee.kind ?? "unknown"));
}
