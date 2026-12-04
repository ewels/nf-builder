// Documentation suggestions (LA-54, F-312): a declaration with no doc comment, a port with no description, a parameter
// with no schema description. Each finding carries an action that opens the place to describe it (ADR 0079); none
// edits text. Registry modules document themselves in `meta.yml`, so their files are skipped.
import {
  type Comment,
  type DescribeAction,
  type FormField,
  type LintContext,
  type LintFinding,
  type LintRule,
  type ParsedDoc,
  parseDocComment,
  type Range,
  returnFor,
  type ScriptItem,
  type TypedName,
} from "@nf-builder/lang-core";
import { keywordRange } from "./legacy.ts";
import { bodyOf } from "./scan.ts";

const field = (
  section: FormField["section"],
  row: number | null,
): FormField => ({
  section,
  row,
  part: row === null ? null : "description",
});

const SCHEMA_PATH = "nextflow_schema.json";

const describe = (
  path: string,
  declaration: string,
  target: FormField,
): DescribeAction => ({
  path,
  declaration,
  field: target,
});

/** The last doc comment before a declaration, as the Configure form reads it. */
const docOf = (item: ScriptItem): Comment | null =>
  (item.leadingComments ?? []).filter((c) => c.kind === "doc").at(-1) ?? null;

const declarations = (context: LintContext): readonly ScriptItem[] =>
  context.registry ? [] : bodyOf(context);

/** Ours (LA-54): a process with no doc comment, at its name. */
export const undocumentedProcess: LintRule = {
  code: "undocumented-process",
  check: (context) =>
    declarations(context).flatMap((item): LintFinding[] =>
      item.kind === "Process" && !docOf(item)
        ? [
            {
              range: item.name.range,
              message: `Process \`${item.name.name}\` has no doc comment -- write a description of what it does`,
              open: describe(
                context.file.path,
                item.name.name,
                field("description", null),
              ),
            },
          ]
        : [],
    ),
};

/** Ours (LA-54): a workflow with no doc comment, at its name (the keyword for the entry workflow). */
export const undocumentedWorkflow: LintRule = {
  code: "undocumented-workflow",
  check: (context) =>
    declarations(context).flatMap((item): LintFinding[] =>
      item.kind === "Workflow" && !docOf(item)
        ? [
            {
              range: item.name ? item.name.range : keywordRange(item.range),
              message: `${item.name ? `Workflow \`${item.name.name}\`` : "The entry workflow"} has no doc comment -- write a description of what it does`,
              open: describe(
                context.file.path,
                item.name?.name ?? "",
                field("description", null),
              ),
            },
          ]
        : [],
    ),
};

/** Whether the doc has a `@param` (or list bullet) with text for `name`. */
const described = (doc: ParsedDoc, name: string): boolean =>
  doc.params.some((e) => e.name === name && e.text !== "");

/**
 * Ours (LA-54): an input, output, take or emit of a documented typed process or workflow with no description. A
 * declaration with no comment gets its one suggestion instead. Record and tuple inputs keep their tags as written, and
 * a legacy process has no form rows, so neither is checked.
 */
export const undocumentedPort: LintRule = {
  code: "undocumented-port",
  check: (context) => {
    const out: LintFinding[] = [];
    const path = context.file.path;
    /** One finding: `what` of `owner` at `range`, to be described with `tag`; the row is in `section`. */
    const flag = (f: {
      range: Range;
      what: string;
      owner: string;
      section: "inputs" | "outputs" | "takes" | "emits";
      row: number;
      declaration: string;
      tag: string;
    }) =>
      out.push({
        range: f.range,
        message: `${f.what} of ${f.owner} has no description -- add \`${f.tag}\` to its doc comment`,
        open: describe(path, f.declaration, field(f.section, f.row)),
      });
    for (const item of declarations(context)) {
      const comment = docOf(item);
      if (!comment) continue;
      const doc = parseDocComment(comment.text);
      if (item.kind === "Process" && item.typed) {
        const name = item.name.name;
        const owner = `process \`${name}\``;
        (item.inputs?.items ?? []).forEach((input, row) => {
          if (input.kind !== "TypedName" || described(doc, input.name.name))
            return;
          flag({
            range: input.range,
            what: `Input \`${input.name.name}\``,
            owner,
            section: "inputs",
            row,
            declaration: name,
            tag: `@param ${input.name.name} <description>`,
          });
        });
        const outputs = item.outputs?.items ?? [];
        const names = outputs.map((o) =>
          o.kind === "NamedOutput" ? o.name.name : "",
        );
        outputs.forEach((output, row) => {
          const own = names[row] as string;
          if (returnFor(doc, own, names) !== "") return;
          flag({
            range: output.range,
            what: own === "" ? "The output" : `Output \`${own}\``,
            owner,
            section: "outputs",
            row,
            declaration: name,
            tag:
              own === ""
                ? "@return <description>"
                : `@return ${own} <description>`,
          });
        });
      } else if (item.kind === "Workflow") {
        const name = item.name?.name ?? "";
        const owner = item.name ? `workflow \`${name}\`` : "the entry workflow";
        (item.takes?.items ?? []).forEach((take: TypedName, row) => {
          if (described(doc, take.name.name)) return;
          flag({
            range: take.range,
            what: `Take \`${take.name.name}\``,
            owner,
            section: "takes",
            row,
            declaration: name,
            tag: `@param ${take.name.name} <description>`,
          });
        });
        (item.emits?.items ?? []).forEach((emit, row) => {
          const own =
            emit.kind === "NamedOutput"
              ? emit.name.name
              : emit.expression.kind === "Variable"
                ? emit.expression.name
                : null;
          if (own === null) return;
          if (doc.returns.some((e) => e.name === own && e.text !== "")) return;
          flag({
            range: emit.range,
            what: `Emit \`${own}\``,
            owner,
            section: "emits",
            row,
            declaration: name,
            tag: `@return ${own} <description>`,
          });
        });
      }
    }
    return out;
  },
};

/**
 * Ours (LA-54): a `params` block parameter that the root `nextflow_schema.json` doesn't describe (LA-53), at its name.
 * A param the schema file lacks entirely is left to the engine's `schema-missing-param` warning. The suggestion's action
 * opens the schema builder at the entry; with no schema file the engine resolves it to creating the file (F-602).
 */
export const undocumentedParam: LintRule = {
  code: "undocumented-param",
  check: (context) => {
    const schema = context.schema();
    if (schema === null) return [];
    return declarations(context).flatMap((item) =>
      item.kind === "ParamsBlock"
        ? item.params
            .filter(
              (param) =>
                !schema.described.has(param.name.name) &&
                (!schema.exists || schema.names.has(param.name.name)),
            )
            .map(
              (param): LintFinding => ({
                range: param.name.range,
                message: `Parameter \`${param.name.name}\` has no description in ${SCHEMA_PATH} -- add one to its entry there`,
                open: describe(
                  SCHEMA_PATH,
                  param.name.name,
                  field("description", null),
                ),
              }),
            )
        : [],
    );
  },
};
