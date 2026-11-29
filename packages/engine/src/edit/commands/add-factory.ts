import type { AddFactory, TextPatch } from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { addStatements } from "./add-statements";

/** The argument text the pack's palette gives `channel.<factory>(...)`; null for a name it doesn't list. */
function insertText(state: EditState, factory: string): string | null {
  for (const category of state.palette.categories)
    for (const item of category.items ?? [])
      if (
        item.kind === "factory" &&
        item.name === factory &&
        typeof item.insert === "string"
      )
        return item.insert;
  return null;
}

/** Appends a bare `channel.<factory>(<insert>)` to the target workflow's `main` (F-314, UX-15, AR-21). */
export function addFactory(state: EditState, command: AddFactory): TextPatch[] {
  const insert = insertText(state, command.factory);
  if (insert === null)
    throw new EditRefusal(
      "invalid",
      `channel.${command.factory} isn't a channel factory the palette offers. Nothing was changed.`,
      command.target.path,
    );
  return addStatements(state, {
    kind: "addStatements",
    target: command.target,
    text: `channel.${command.factory}(${insert})`,
  });
}
