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
  | { kind: "config"; scope: string }
  | { kind: "plugin"; id: string; item: "function" | "factory"; name: string };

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
 * The action of a palette item, or null while the item can't be added from the palette: operators (they need an edge,
 * F-308), the `plugins` item (the registry adds it, F-505) and a plugin's operators.
 */
export function paletteAction(
  item: Pick<PaletteViewItem, "key">,
): PaletteAction | null {
  const { key } = item;
  if (CONSTRUCTS.has(key)) return { kind: key } as PaletteAction;
  if (key.startsWith("factory:"))
    return { kind: "factory", name: key.slice("factory:".length) };
  if (key.startsWith("config:")) {
    const scope = key.slice("config:".length);
    return scope === "plugins" ? null : { kind: "config", scope };
  }
  const plugin = /^plugin:([^:]+):(function|factory):(.+)$/.exec(key);
  if (plugin)
    return {
      kind: "plugin",
      id: plugin[1] as string,
      item: plugin[2] as "function" | "factory",
      name: plugin[3] as string,
    };
  return null;
}

/** Whether the item asks the user to pick a source before it is added (F-314). */
export const needsPicker = (action: PaletteAction): boolean =>
  action.kind === "include" || action.kind === "include-pipeline";
