import type { ScriptSourceFile } from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";

/** The folder of a meta.yml's `main.nf`: the sibling script. */
export const siblingScript = (path: string): string =>
  path.includes("/")
    ? `${path.slice(0, path.lastIndexOf("/"))}/main.nf`
    : "main.nf";

/** The name of the one process or workflow the sibling script defines ("" when it has none). */
export function siblingName(state: EditState, path: string): string {
  const source = state.model.file(siblingScript(path))?.source as
    | ScriptSourceFile
    | undefined;
  for (const item of source?.ast?.body ?? [])
    if (item.kind === "Process") return item.name.name;
    else if (item.kind === "Workflow" && item.name) return item.name.name;
  return "";
}
