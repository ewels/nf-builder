// AddStatements (F-315, AR-21): statements as source text appended to a workflow's `main`. The text is parsed alone
// under the file's feature flags (AR-24: text that isn't only statements is refused), then the declaration is printed
// once. Names are not resolved here; the paste planner has done that.
import {
  type AddStatements,
  NO_RANGE,
  type ScriptSourceFile,
  type Section,
  type Statement,
  type TextPatch,
  type WorkflowDef,
} from "@nf-builder/lang-core";
import { flagPrefix, withPrefix } from "../../form/declaration-text";
import { createSourceFile } from "../../source/source-file";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { locateWorkflow } from "../workflow";

const HOST_PATH = "statements.nf";

/** `node` with every range reset, so the printer lays the statements out on their own and not by another file's lines. */
function withoutRanges<T>(node: T): T {
  if (Array.isArray(node)) return node.map(withoutRanges) as T;
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    out[key] =
      key === "range" || key.endsWith("Range")
        ? NO_RANGE
        : key === "leadingComments" || key === "trailingComments"
          ? value
          : withoutRanges(value);
  }
  return out as T;
}

/**
 * The statements `text` holds, without positions, parsed under `file`'s feature flags; refuses text that doesn't parse
 * or isn't only statements (AR-24). `refuse` builds the refusal from a reason.
 */
export function parseStatements(
  state: EditState,
  file: ScriptSourceFile,
  text: string,
  refuse: (why: string) => EditRefusal,
): Statement[] {
  if (text.trim() === "") throw refuse("there are none");
  const head = withPrefix(flagPrefix(file), "");
  const host = `${head}workflow {\n    main:\n${text}\n}\n`;
  const parsed = createSourceFile(HOST_PATH, host, state.parser);
  if (parsed.language !== "nextflow" || parsed.problems.length > 0)
    throw refuse(parsed.problems[0]?.message ?? "the text doesn't parse");
  const items = (parsed.ast?.body ?? []).filter(
    (i) => i.range.start >= head.length,
  );
  const only = items[0];
  if (items.length !== 1 || only?.kind !== "Workflow")
    throw refuse("the text isn't only statements");
  const host_def = only as WorkflowDef;
  if (
    host_def.takes ||
    host_def.emits ||
    host_def.publishers ||
    host_def.onComplete ||
    host_def.onError ||
    !host_def.main ||
    host_def.main.items.length === 0
  )
    throw refuse("the text isn't only statements");
  return withoutRanges(host_def.main.items) as Statement[];
}

export function addStatements(
  state: EditState,
  command: AddStatements,
): TextPatch[] {
  const { file, def } = locateWorkflow(state, command.target);
  const refuse = (why: string) =>
    new EditRefusal(
      "invalid",
      `These statements can't be added: ${why}. Nothing was changed.`,
      file.path,
    );
  const added = parseStatements(state, file, command.text, refuse);
  const main: Section<Statement> = def.main
    ? { ...def.main, items: [...def.main.items, ...added] }
    : {
        kind: "Section",
        label: "main",
        labelRange: null,
        items: added,
        range: NO_RANGE,
      };
  const edit = reprintDeclaration(
    file,
    def,
    { ...def, main },
    state.parser.printer,
  );
  return [{ kind: "edit", path: file.path, edits: [edit] }];
}
