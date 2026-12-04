// Planning the insert of a registry module into a workflow tab (F-504, IO-32, F-111, ADR 0060, ADR 0088): which folder
// the include rules look in, whether it is already there, and the name the call gets. The page adds the bundle to the
// first command when `needsBundle` is set, so the worker never sees the network.
import type { EditCommand, WorkflowTarget } from "@nf-builder/lang-core";
import type { PaletteAddPlan } from "../palette-add";
import { formatNodeKey } from "../projection/keys";
import type { EditState } from "./apply";
import { callsAlready } from "./commands/add-call";
import { registryFolderOf } from "./commands/insert-registry-module";
import { builtinNames, freshName, isIdentifier } from "./names";
import { EditRefusal } from "./refusal";
import { locateWorkflow } from "./workflow";

export interface RegistryInsertRequest {
  readonly module: string;
  /** The name the module's main.nf defines (the index's `component`). */
  readonly component: string;
  readonly target: WorkflowTarget;
}

/** A palette add plan whose first command, when `needsBundle`, still needs the module's bundle. */
export interface RegistryInsertPlanBody extends PaletteAddPlan {
  /** The registry folder the include rules look in, such as `modules/nf-core/fastqc`. */
  readonly folder: string;
  /** The folder is already in the project: it is reused, never overwritten. */
  readonly present: boolean;
  /** The first command is an `InsertRegistryModule` with `bundle: null` that the page must fill in. */
  readonly needsBundle: boolean;
  /** The caller already includes the module under `name` and doesn't call it yet: only the call is added. */
  readonly include: "new" | "existing";
}

export function planRegistryInsert(
  state: EditState,
  request: RegistryInsertRequest,
): RegistryInsertPlanBody {
  const { module, component, target } = request;
  const caller = target.path;
  if (!isIdentifier(component))
    throw new EditRefusal(
      "invalid",
      `The registry doesn't say which name ${module} defines.`,
      caller,
    );
  const { def } = locateWorkflow(state, target);
  const { folder, found, incomplete } = registryFolderOf(state, caller, module);
  if (!found && incomplete !== null)
    throw new EditRefusal(
      "invalid",
      `${incomplete} exists but isn't a complete registry module.`,
      incomplete,
    );
  const where = target.workflow
    ? `workflow ${target.workflow}`
    : "the entry workflow";
  const scope = state.model.file(caller)?.scope ?? new Map();
  const callKey = (callee: string) =>
    formatNodeKey({
      path: target.path,
      workflow: target.workflow,
      local: { kind: "unassigned", callee, occurrence: 1 },
    });
  const call = (callee: string): EditCommand => ({
    kind: "addCall",
    target,
    callee,
  });
  const shown = (name: string) =>
    name === component ? name : `${component} as ${name}`;
  const result = (
    name: string,
    include: "new" | "existing",
  ): RegistryInsertPlanBody => {
    const commands: EditCommand[] = [];
    if (include === "new")
      commands.push({
        kind: "insertRegistryModule",
        caller,
        module,
        component,
        alias: name === component ? null : name,
        bundle: null,
      });
    commands.push(call(name));
    const reused = found
      ? ` The folder ${folder} was already in the project, so it was reused.`
      : "";
    return {
      label: `Insert module ${module}`,
      name,
      path: `${folder}/main.nf`,
      commands,
      node: { key: callKey(name) },
      open: null,
      summary: `Inserted ${module} as ${shown(name)} in ${where}.${reused}`,
      folder,
      present: found,
      needsBundle: include === "new" && !found,
      include,
    };
  };
  // an include of this module the workflow doesn't call yet is used as it is
  for (const [name, binding] of scope) {
    if (
      binding.kind === "include" &&
      binding.include.target.kind === "file" &&
      binding.include.target.module === module &&
      binding.entry.entry.name.name === component &&
      !callsAlready(def, name)
    )
      return result(name, "existing");
  }
  const taken = new Set<string>([
    ...scope.keys(),
    ...builtinNames(state.catalogue),
  ]);
  return result(freshName(component, taken), "new");
}
