// What a double-click on a node opens (F-303, UX-40, UX-42): pure, from the projected node alone. The address says what
// the form edits (F-316).
import type { FormAddress, GraphNode } from "@nf-builder/lang-core";

export type PopupTarget =
  | {
      readonly kind: "form";
      readonly at: FormAddress;
      readonly title: string;
    }
  /** A workflow call: double-click and Enter open its tab (ADR 0068); the header's Edit opens the form. */
  | {
      readonly kind: "workflow";
      readonly at: FormAddress;
      readonly title: string;
    }
  | { readonly kind: "unavailable"; readonly reason: string };

const unavailable = (reason: string): PopupTarget => ({
  kind: "unavailable",
  reason,
});

/** Short enough for a tooltip and a toast (F-319): "Params nodes have no Configure form yet." */
const noForm = (kind: string): string =>
  `${kind.charAt(0).toUpperCase()}${kind.slice(1)} nodes have no Configure form yet.`;

/** The popup a node opens: Configure for a call of a modelled typed process or a named workflow, else nothing, with the reason why. */
export function popupTarget(node: GraphNode): PopupTarget {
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
    name: callee.name,
  };
  if (callee.kind === "workflow")
    return { kind: "workflow", at, title: `Edit workflow ${callee.name}` };
  if (callee.kind === "process" && callee.typed === false)
    return unavailable(
      "Editing legacy processes arrives with Migrate to typed.",
    );
  if (callee.kind === "process" && callee.typed === true)
    return { kind: "form", at, title: `Edit process ${callee.name}` };
  return unavailable(noForm(callee.kind ?? "unknown"));
}
