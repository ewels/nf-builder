import type { PaletteViewItem } from "@nf-builder/lang-core";

/** What adding a palette item to the canvas does (F-301, F-314, UX-15). */
export type PaletteAction =
  | { kind: "process" }
  | { kind: "workflow" }
  | { kind: "exec-process" }
  | { kind: "agent" }
  | { kind: "include-pipeline" }
  | { kind: "include" }
  | { kind: "params" }
  | { kind: "output" }
  | { kind: "record" }
  | { kind: "enum" }
  | { kind: "function" }
  | { kind: "factory"; name: string }
  | { kind: "operator"; name: string }
  | { kind: "config"; scope: string }
  | {
      kind: "plugin";
      id: string;
      item: "function" | "factory" | "operator";
      name: string;
    };

const CONSTRUCTS = new Set([
  "process",
  "workflow",
  "exec-process",
  "agent",
  "include-pipeline",
  "include",
  "params",
  "output",
  "record",
  "enum",
  "function",
]);

/**
 * The action of a palette item, or null while the item can't be added from the palette: the `plugins` item (the registry
 * adds it, F-505). An operator (or a plugin's) has an action too, but needs an edge to insert into (F-308).
 */
export function paletteAction(
  item: Pick<PaletteViewItem, "key">,
): PaletteAction | null {
  const { key } = item;
  if (CONSTRUCTS.has(key)) return { kind: key } as PaletteAction;
  if (key.startsWith("factory:"))
    return { kind: "factory", name: key.slice("factory:".length) };
  if (key.startsWith("operator:"))
    return { kind: "operator", name: key.slice("operator:".length) };
  if (key.startsWith("config:")) {
    const scope = key.slice("config:".length);
    return scope === "plugins" ? null : { kind: "config", scope };
  }
  const plugin = /^plugin:([^:]+):(function|factory|operator):(.+)$/.exec(key);
  if (plugin)
    return {
      kind: "plugin",
      id: plugin[1] as string,
      item: plugin[2] as "function" | "factory" | "operator",
      name: plugin[3] as string,
    };
  return null;
}

/** Whether the item asks the user to pick a source before it is added (F-314). */
export const needsPicker = (action: PaletteAction): boolean =>
  action.kind === "include" || action.kind === "include-pipeline";

/** Whether the palette key is an operator, a core one or a plugin's: it is inserted into an edge (F-308). */
export function isOperatorKey(key: string): boolean {
  const action = paletteAction({ key });
  return (
    action?.kind === "operator" ||
    (action?.kind === "plugin" && action.item === "operator")
  );
}
