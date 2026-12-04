// What the meta.yml form shows (FI-20) and the update preview (FI-21). Both read the project as it is; neither changes it.

import type { EditState } from "../edit/apply";
import {
  planModuleSpecUpdate,
  updateBlock,
} from "../edit/commands/module-spec";
import { EditRefusal } from "../edit/refusal";
import { registryFoldersOf } from "../files/registry";
import { readModuleSpec } from "./read";
import { siblingName } from "./sibling";
import type { ModuleSpecUpdatePreview, ModuleSpecView } from "./types";

/** The form's data for the meta.yml at `path`; throws `EditRefusal` when there is no such file. */
export function moduleSpecView(state: EditState, path: string): ModuleSpecView {
  const file = state.model.file(path);
  if (!file)
    throw new EditRefusal("not-found", `There is no file ${path}.`, path);
  const read = readModuleSpec(file.source.text);
  const registry = registryFoldersOf(state.model).find((f) =>
    path.startsWith(`${f.path}/`),
  );
  const blocked = updateBlock(state, path);
  const update =
    blocked !== null
      ? ({ available: false, reason: blocked } as const)
      : ({
          available: true,
          definition: siblingName(state, path),
        } as const);
  const empty = {
    path,
    kind: null,
    name: null,
    description: null,
    keywords: [],
    authors: [],
    maintainers: [],
    tools: [],
    inputs: [],
    outputs: [],
    topics: [],
  } as const;
  if ("problem" in read)
    return {
      ...empty,
      editable: {
        reason: `The YAML has an error (${read.problem.message}), so the form can't edit it until you fix it in the Code tab.`,
      },
      update: { available: false, reason: blocked ?? read.problem.message },
    };
  return {
    path,
    ...read,
    editable: registry
      ? {
          reason: `${path} is inside the registry module ${registry.module}, so it is read-only. Make a local copy to edit it.`,
        }
      : true,
    update,
  };
}

/** The meta.yml as Update from process would write it; throws `EditRefusal` when it can't. */
export function moduleSpecUpdatePreview(
  state: EditState,
  path: string,
  revision: number,
): ModuleSpecUpdatePreview {
  const plan = planModuleSpecUpdate(state, path);
  return {
    revision,
    before: plan.before,
    after: plan.after,
    changed: plan.before !== plan.after,
    definition: plan.definition,
  };
}
