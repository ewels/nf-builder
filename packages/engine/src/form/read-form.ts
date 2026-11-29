// Reading the form of whatever a `FormAddress` names (F-316, UX-41). Declarations are the only kind with forms so far.
import type {
  AstNode,
  DeclarationForm,
  FormAddress,
  LegacyProcess,
  ScriptCatalogue,
  ScriptSourceFile,
  TypedProcess,
  WorkflowDef,
} from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { EditRefusal } from "../edit/refusal";
import { declarationSource, expectedOf } from "./declaration-text";
import { legacyProcessForm } from "./read-legacy";
import { processForm } from "./read-process";
import { workflowForm } from "./read-workflow";

/** The form of `d`; null for a declaration the form can't model (records, functions, ...). */
export function declarationFormOf(
  file: ScriptSourceFile,
  d: AstNode,
  catalogue: ScriptCatalogue,
): DeclarationForm | null {
  if (d.kind === "Process")
    return (d as TypedProcess).typed
      ? processForm(file, d as TypedProcess, catalogue)
      : legacyProcessForm(file, d as LegacyProcess, catalogue);
  if (d.kind === "Workflow" && (d as WorkflowDef).name !== null)
    return workflowForm(file, d as WorkflowDef);
  return null;
}

export interface FormRead {
  readonly form: DeclarationForm;
  readonly file: ScriptSourceFile;
  readonly declaration: AstNode;
  /** The declaration's text as the Code tab shows it, and where it sits in its file. */
  readonly source: { text: string; start: number; end: number };
}

/** The form `at` names, with its text; a refusal for an address without a form. */
export function formAt(
  state: EditState,
  at: FormAddress,
): FormRead | EditRefusal {
  if (at.kind !== "declaration")
    return new EditRefusal("invalid", "That has no Configure form yet.");
  const model = state.model.file(at.path);
  const declaration = model?.declarations.get(at.name)?.declaration;
  if (
    !model ||
    model.source.language !== "nextflow" ||
    !declaration ||
    expectedOf(declaration) === null
  )
    return new EditRefusal(
      "not-found",
      `${at.name} isn't a process or workflow in ${at.path}.`,
      at.path,
    );
  const form = declarationFormOf(model.source, declaration, state.catalogue);
  if (form === null)
    return new EditRefusal(
      "invalid",
      `${at.name} isn't a process or a named workflow, so it has no form.`,
      at.path,
    );
  return {
    form,
    file: model.source,
    declaration,
    source: declarationSource(model.source, declaration),
  };
}
