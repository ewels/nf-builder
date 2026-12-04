// UpdateDeclaration (F-303, F-316, F-306, F-323, UX-41, UX-44, AR-21): the Configure form of a named declaration becomes its
// text. This picks the kind: a typed process is `update-process.ts`, a legacy process `update-legacy.ts` (it stays
// legacy, UX-45), a workflow `update-workflow.ts`, a record
// `update-record.ts` and a function `update-function.ts`.
import type {
  ScriptSourceFile,
  TextPatch,
  UpdateDeclaration,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { updateFunction } from "./update-function";
import { updateLegacy } from "./update-legacy";
import { updateProcess } from "./update-process";
import { updateRecord } from "./update-record";
import { updateWorkflow } from "./update-workflow";

export function updateDeclaration(
  state: EditState,
  command: UpdateDeclaration,
): TextPatch[] {
  const { path, name, form } = command;
  const model = state.model.file(path);
  if (model?.source.language !== "nextflow")
    throw new EditRefusal("not-found", `There is no script ${path}.`, path);
  const found = model.declarations.get(name);
  if (!found)
    throw new EditRefusal(
      "not-found",
      `${path} doesn't declare ${name}.`,
      path,
    );
  const declaration = found.declaration;
  if (declaration.kind === "Unparsed")
    throw new EditRefusal(
      "invalid",
      `${name} has code that doesn't parse. Fix it in the Code tab before editing it here.`,
      path,
    );
  const file = model.source as ScriptSourceFile;
  if (declaration.kind === "Workflow" && form.kind === "workflow")
    return updateWorkflow(state, path, file, declaration, form);
  if (declaration.kind === "Record" && form.kind === "record")
    return updateRecord(state, path, file, declaration, form);
  if (declaration.kind === "Function" && form.kind === "function")
    return updateFunction(state, path, file, declaration, form);
  if (declaration.kind !== "Process")
    throw new EditRefusal(
      "invalid",
      `${name} isn't a process, a workflow, a record or a function, so the form can't edit it.`,
      path,
    );
  if (declaration.typed) {
    if (form.kind !== "typedProcess")
      throw new EditRefusal(
        "invalid",
        "That form is not for a typed process.",
        path,
      );
    return updateProcess(state, path, file, declaration, form);
  }
  if (form.kind !== "legacyProcess")
    throw new EditRefusal(
      "invalid",
      "That form is not for a legacy process.",
      path,
    );
  return updateLegacy(state, path, file, declaration, form);
}
