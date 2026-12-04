// Reading the form of whatever a `FormAddress` names (F-316, F-305, UX-41): a process or workflow, the params or output
// block, or the chain or channel factory a node stands for.
import type {
  AstNode,
  DeclarationForm,
  Expression,
  FormAddress,
  FunctionDef,
  LegacyProcess,
  RecordDef,
  ScriptCatalogue,
  ScriptSourceFile,
  TypedProcess,
  WorkflowDef,
} from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { findByRange } from "../edit/nodes";
import { EditRefusal } from "../edit/refusal";
import { itemSpan } from "../edit/splice";
import { graphNode, locateWorkflow } from "../edit/workflow";
import {
  declarationSource,
  type ExpectedDeclaration,
  expectedOf,
} from "./declaration-text";
import {
  outputBlockOf,
  outputsForm,
  paramsBlockOf,
  paramsForm,
} from "./read-blocks";
import { functionForm, includeForm, recordForm } from "./read-declarations";
import { legacyProcessForm } from "./read-legacy";
import { processForm } from "./read-process";
import { statementForm, unwrapped } from "./read-statement";
import { workflowForm } from "./read-workflow";

/** The form of `d`; null for a declaration the form can't model (enums, agents, ...). */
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
  if (d.kind === "Record") return recordForm(file, d as RecordDef);
  if (d.kind === "Function") return functionForm(file, d as FunctionDef);
  return null;
}

/** What the Code tab's text has to be for a form: one item of a kind, or the expression of a chain or a factory. */
export type ExpectedText =
  | ExpectedDeclaration
  | { readonly kind: "Statement"; readonly node: "chain" | "factory" };

export interface FormRead {
  readonly form: DeclarationForm;
  readonly file: ScriptSourceFile;
  /** The declaration or block the text is of; for a chain or a factory, the expression. */
  readonly declaration: AstNode;
  /** The text as the Code tab shows it, and where it sits in its file. */
  readonly source: { text: string; start: number; end: number };
  readonly expected: ExpectedText;
}

const nextflowFile = (state: EditState, path: string): ScriptSourceFile => {
  const model = state.model.file(path);
  if (model?.source.language !== "nextflow" || model.source.ast === null)
    throw new EditRefusal(
      "not-found",
      `${path} isn't a Nextflow script.`,
      path,
    );
  return model.source as ScriptSourceFile;
};

/** The params block, as a form; legacy `params.x = ...` assignments and a script with no block have none. */
function paramsRead(state: EditState, path: string): FormRead {
  const file = nextflowFile(state, path);
  const body = file.ast?.body ?? [];
  if (
    body.some(
      (i) =>
        i.kind === "LegacyParam" ||
        (i.kind === "Unparsed" &&
          i.problems.some((p) => /legacy param/i.test(p.message))),
    )
  )
    throw new EditRefusal(
      "invalid",
      "Legacy params are edited in the Code tab.",
      path,
    );
  const block = paramsBlockOf(file);
  if (block === null)
    throw new EditRefusal(
      "invalid",
      `${path} has no params block yet. Add a param from the palette first.`,
      path,
    );
  const span = itemSpan(block);
  return {
    form: paramsForm(file, block),
    file,
    declaration: block,
    source: { text: file.text.slice(span.start, span.end), ...span },
    expected: { kind: "ParamsBlock", typed: null },
  };
}

function outputsRead(state: EditState, path: string): FormRead {
  const file = nextflowFile(state, path);
  const block = outputBlockOf(file);
  if (block === null)
    throw new EditRefusal(
      "invalid",
      `${path} has no output block yet. Add an output from the palette first.`,
      path,
    );
  const span = itemSpan(block);
  return {
    form: outputsForm(file, block),
    file,
    declaration: block,
    source: { text: file.text.slice(span.start, span.end), ...span },
    expected: { kind: "OutputBlock", typed: null },
  };
}

/** The include at `index` among the file's includes, as a form. */
function includeRead(state: EditState, path: string, index: number): FormRead {
  const file = nextflowFile(state, path);
  const resolved = state.model.file(path)?.includes[index];
  if (resolved?.kind !== "script")
    throw new EditRefusal(
      "not-found",
      `${path} has no include number ${index + 1}.`,
      path,
    );
  return {
    form: includeForm(resolved.node, resolved.target),
    file,
    declaration: resolved.node,
    source: declarationSource(file, resolved.node),
    expected: { kind: "Include", typed: null },
  };
}

function statementRead(
  state: EditState,
  at: Extract<FormAddress, { kind: "statement" }>,
): FormRead {
  const { file, def, projection } = locateWorkflow(state, at.target);
  const node = graphNode(projection, at.node);
  if (node.kind !== "chain" && node.kind !== "factory")
    throw new EditRefusal(
      "invalid",
      `${node.label} isn't an operator chain or a channel factory.`,
      file.path,
    );
  const expression: Expression | null = findByRange(def, node.range);
  const form =
    expression !== null && unwrapped(expression).kind === "MethodCall"
      ? statementForm(file, expression)
      : null;
  if (expression === null || form === null)
    throw new EditRefusal(
      "invalid",
      `${node.label} is written in a way the form can't edit (with pipes, for example). Edit it in the Code tab.`,
      file.path,
    );
  const { start, end } = expression.range;
  return {
    form,
    file,
    declaration: expression,
    source: { text: file.text.slice(start, end), start, end },
    expected: { kind: "Statement", node: node.kind },
  };
}

/** The form `at` names, with its text; a refusal for an address without a form. */
export function formAt(
  state: EditState,
  at: FormAddress,
): FormRead | EditRefusal {
  try {
    if (at.kind === "params") return paramsRead(state, at.path);
    if (at.kind === "outputs") return outputsRead(state, at.path);
    if (at.kind === "statement") return statementRead(state, at);
    if (at.kind === "include") return includeRead(state, at.path, at.index);
  } catch (e) {
    if (e instanceof EditRefusal) return e;
    throw e;
  }
  if (at.kind !== "declaration")
    return new EditRefusal("invalid", "That has no Configure form yet.");
  const model = state.model.file(at.path);
  const declaration = model?.declarations.get(at.name)?.declaration;
  const expected = declaration ? expectedOf(declaration) : null;
  if (
    !model ||
    model.source.language !== "nextflow" ||
    !declaration ||
    expected === null
  )
    return new EditRefusal(
      "not-found",
      `${at.name} isn't a declaration in ${at.path}.`,
      at.path,
    );
  const form = declarationFormOf(model.source, declaration, state.catalogue);
  if (form === null)
    return new EditRefusal(
      "invalid",
      `${at.name} isn't a process, a named workflow, a record or a function, so it has no form.`,
      at.path,
    );
  return {
    form,
    file: model.source,
    declaration,
    source: declarationSource(model.source, declaration),
    expected,
  };
}
