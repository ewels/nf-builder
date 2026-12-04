// The Code tab for the kinds the popup edits (F-304, F-305, F-323, UX-43, UX-44): text to form, text to printed text, and a
// form to text, for a process, a workflow, a record, a function, an include, the params or output block, and a chain or channel factory. A declaration's
// own rules live in `declaration-text.ts` and `UpdateDeclaration`; the blocks and statements are applied here to a copy.
import type {
  DeclarationForm,
  ParseProblem,
  WorkflowDef,
} from "@nf-builder/lang-core";
import {
  applyCommand,
  commit,
  createEditState,
  type EditState,
} from "../edit/apply";
import { rewriteInclude } from "../edit/commands/update-include";
import { rewriteStatement } from "../edit/commands/update-statement";
import { replaceNode } from "../edit/nodes";
import { itemSpan, reprintDeclaration } from "../edit/splice";
import {
  DECLARATION_PATH,
  formatDeclarationText,
  itemName,
  parseDeclarationText,
  parseStatementText,
  statementTextOf,
  WRONG_KIND,
} from "./declaration-text";
import { formCommand } from "./form-command";
import { formChanged } from "./form-diff";
import {
  outputBlockOf,
  outputsForm,
  paramsBlockOf,
  paramsForm,
} from "./read-blocks";
import { includeFormOf, readOnlyText } from "./read-declarations";
import { declarationFormOf, type FormRead } from "./read-form";
import { statementForm } from "./read-statement";

export type CodeParse =
  | { readonly ok: true; readonly name: string; readonly form: DeclarationForm }
  | {
      readonly ok: false;
      readonly message: string;
      readonly problems: readonly ParseProblem[];
    };

const refused = (message: string): CodeParse => ({
  ok: false,
  message,
  problems: [],
});

/** The form of `text`, which has to be one item (or expression) of the kind `found` is. */
export function parseCodeText(
  state: EditState,
  found: FormRead,
  prefix: string,
  text: string,
): CodeParse {
  const { expected } = found;
  if (expected.kind === "Statement") {
    const parsed = parseStatementText(
      state.parser,
      prefix,
      text,
      expected.node,
    );
    if (!parsed.ok) return parsed;
    const form = statementForm(parsed.file, parsed.expression);
    return form === null ? refused(WRONG_KIND) : { ok: true, name: "", form };
  }
  const parsed = parseDeclarationText(state.parser, prefix, text, expected);
  if (!parsed.ok) return parsed;
  const { item } = parsed;
  const form: DeclarationForm | null =
    item.kind === "ParamsBlock"
      ? paramsForm(parsed.file, item)
      : item.kind === "OutputBlock"
        ? outputsForm(parsed.file, item)
        : item.kind === "Include"
          ? includeFormOf(
              item,
              readOnlyText(item.source.value),
              item.source.value.startsWith("plugin/"),
            )
          : declarationFormOf(parsed.file, item, state.catalogue);
  return form === null
    ? refused(WRONG_KIND)
    : { ok: true, name: itemName(item), form };
}

/** `text` as the printer lays it out. */
export function formatCodeText(
  state: EditState,
  found: FormRead,
  prefix: string,
  text: string,
):
  | { readonly ok: true; readonly text: string }
  | Extract<CodeParse, { ok: false }> {
  const { expected } = found;
  if (expected.kind !== "Statement")
    return formatDeclarationText(state.parser, prefix, text, expected);
  const parsed = parseStatementText(state.parser, prefix, text, expected.node);
  if (!parsed.ok) return parsed;
  const printed = state.parser.printer.printDeclaration(parsed.workflow, {
    layout: state.parser.printer.createLayout(parsed.file.text),
  });
  return { ok: true, text: statementTextOf(printed.text) };
}

/**
 * The text the form gives a block or a statement: `form` applied to `base` (the Code tab's text, or the project's own
 * when null) in a copy, and the text read back. An unchanged form leaves the text as it was.
 */
export async function renderCodeText(
  state: EditState,
  version: string,
  found: FormRead,
  prefix: string,
  base: string | null,
  form: DeclarationForm,
  at: Parameters<typeof formCommand>[0],
): Promise<
  | { readonly ok: true; readonly text: string }
  | Extract<CodeParse, { ok: false }>
  | { readonly ok: false; readonly message: string; readonly problems: [] }
> {
  const text = base ?? found.source.text;
  const { expected } = found;
  if (expected.kind === "Statement") {
    const parsed = parseStatementText(
      state.parser,
      prefix,
      text,
      expected.node,
    );
    if (!parsed.ok) return parsed;
    const read = statementForm(parsed.file, parsed.expression);
    if (JSON.stringify(read) === JSON.stringify(form))
      return { ok: true, text };
    try {
      const next = rewriteStatement(
        state,
        parsed.file,
        parsed.expression,
        form,
        at.kind === "statement" ? at.target.path : DECLARATION_PATH,
      );
      const edit = reprintDeclaration(
        parsed.file,
        parsed.workflow as WorkflowDef,
        replaceNode(parsed.workflow, parsed.expression, next),
        state.parser.printer,
      );
      return { ok: true, text: statementTextOf(edit.text) };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        problems: [],
      };
    }
  }
  // an include: its text rewritten from the form, without the checks that need the project (they run on Apply)
  if (expected.kind === "Include") {
    if (form.kind !== "include")
      return {
        ok: false,
        message: "That form is not for this include.",
        problems: [],
      };
    const parsed = parseDeclarationText(state.parser, prefix, text, expected);
    if (!parsed.ok) return parsed;
    if (parsed.item.kind !== "Include")
      return { ok: false, message: WRONG_KIND, problems: [] };
    const read = includeFormOf(
      parsed.item,
      form.sourceReadOnly,
      form.entriesReadOnly,
    );
    if (!formChanged(read, form)) return { ok: true, text };
    const printed = state.parser.printer.printDeclaration(
      rewriteInclude(parsed.item, form),
      { layout: state.parser.printer.createLayout(parsed.file.text) },
    );
    return { ok: true, text: printed.text.replace(/\r?\n$/, "") };
  }
  // a block: the script it is in, as a copy with `base` in place of the block, takes the command
  const { file, source } = found;
  const scratch = await createEditState(version, [
    {
      path: DECLARATION_PATH,
      text:
        file.text.slice(0, source.start) +
        (base ?? source.text) +
        file.text.slice(source.end),
    },
  ]);
  const command = formCommand(
    at.kind === "params" || at.kind === "outputs"
      ? { ...at, path: DECLARATION_PATH }
      : at,
    form,
  );
  if (
    command === null ||
    (command.kind !== "updateParams" && command.kind !== "updateOutputs")
  )
    return {
      ok: false,
      message: "That form is not for this block.",
      problems: [],
    };
  const applied = applyCommand(scratch, command);
  if (!applied.ok) {
    // nothing to change is not a problem here: the text stays
    if (/nothing to change/i.test(applied.message)) return { ok: true, text };
    return { ok: false, message: applied.message, problems: [] };
  }
  commit(scratch, applied);
  const model = scratch.model.file(DECLARATION_PATH)?.source;
  if (model?.language !== "nextflow")
    return {
      ok: false,
      message: "The form's code wasn't found.",
      problems: [],
    };
  const block =
    command.kind === "updateParams"
      ? paramsBlockOf(model)
      : outputBlockOf(model);
  if (block === null)
    return {
      ok: true,
      text: command.kind === "updateParams" ? "params {\n}" : "output {\n}",
    };
  const span = itemSpan(block);
  return { ok: true, text: model.text.slice(span.start, span.end) };
}
