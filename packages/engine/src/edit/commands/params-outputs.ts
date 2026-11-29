// UpdateParams and UpdateOutputs (F-314, UX-12, LA-40, AR-21). Both take the full row list of their block (so F-305's
// editor can reuse them) but only append in F-314: existing rows must come first and unchanged and keep their bytes.
import {
  type NamedOutput,
  NO_RANGE,
  type OutputBlock,
  type OutputDeclRow,
  type ParamRow,
  type ParamsBlock,
  type ScriptSourceFile,
  type Section,
  type Statement,
  type TextEdit,
  type TextPatch,
  type UpdateOutputs,
  type UpdateParams,
  type WorkflowDef,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { isIdentifier, namesInWorkflow } from "../names";
import { namedOutput, nullLiteral, variable } from "../nodes";
import { EditRefusal } from "../refusal";
import { itemSpan, reprintDeclaration, withEndings } from "../splice";
import { parseStatements } from "./add-statements";
import {
  declarationInsertion,
  PARAMS_ANCHORS,
  typedScript,
} from "./declarations";

const TYPE_TEXT = /^[A-Za-z_][A-Za-z0-9_.]*(<[^\n;{}:]*>)?\??$/;
const NOT_YET =
  "Changing, removing or reordering existing rows isn't supported yet; only new rows can be added.";

const slice = (file: ScriptSourceFile, r: { start: number; end: number }) =>
  file.text.slice(r.start, r.end);

/** The whitespace that starts the line `offset` is on. */
function indentAt(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? "";
}

/** Appends `text` as a new line after the last of the block's items, or just inside an empty block. */
function appendToBlock(
  file: ScriptSourceFile,
  block: { range: { start: number; end: number } },
  last: { range: { start: number; end: number } } | undefined,
  lines: string,
): TextEdit {
  const nl = withEndings(file, "\n");
  const body = withEndings(file, lines);
  if (last) {
    const at = itemSpan(last as never).end;
    const indent = indentAt(file.text, last.range.start);
    return { start: at, end: at, text: nl + indent + body };
  }
  // an empty block: the new line goes before the closing brace, which sits on its own line
  const close = block.range.end - 1;
  const before = file.text.slice(0, close);
  const lead = /\n[ \t]*$/.test(before) ? "" : nl;
  return {
    start: close,
    end: close,
    text: `${lead}    ${body.replace(/\n(?=.)/g, `${nl}    `)}${nl}`,
  };
}

function checkAppendOnly<R extends { origin: string | null; name: string }>(
  rows: readonly R[],
  existing: readonly { name: string; same(row: R): boolean }[],
  path: string,
): R[] {
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  const kept = rows.slice(0, existing.length);
  existing.forEach((e, i) => {
    const row = kept[i];
    if (!row || row.origin !== e.name || row.name !== e.name || !e.same(row))
      throw refuse(NOT_YET);
  });
  const added = rows.slice(existing.length);
  if (added.some((r) => r.origin !== null)) throw refuse(NOT_YET);
  if (added.length === 0)
    throw refuse("There is nothing to add: every row is already there.");
  const seen = new Set(existing.map((e) => e.name));
  for (const r of added) {
    if (!isIdentifier(r.name))
      throw refuse(
        `"${r.name}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`,
      );
    if (seen.has(r.name))
      throw refuse(
        `${r.name} is already declared in ${path}. Pick another name.`,
      );
    seen.add(r.name);
  }
  return added;
}

/** The rows of the script's `params` block as `UpdateParams` takes them back. */
export function paramRows(file: ScriptSourceFile): ParamRow[] {
  const block = file.ast?.body.find(
    (i): i is ParamsBlock => i.kind === "ParamsBlock",
  );
  return (block?.params ?? []).map((p) => ({
    origin: p.name.name,
    name: p.name.name,
    type: p.type ? slice(file, p.type.range) : "",
    value: p.defaultValue ? slice(file, p.defaultValue.range) : null,
  }));
}

/** The rows of the script's `output` block as `UpdateOutputs` takes them back. */
export function outputRows(file: ScriptSourceFile): OutputDeclRow[] {
  const block = file.ast?.body.find(
    (i): i is OutputBlock => i.kind === "OutputBlock",
  );
  return (block?.outputs ?? []).map((o) => ({
    origin: o.name.name,
    name: o.name.name,
    type: o.type ? slice(file, o.type.range) : null,
    path: declaredPath(file, o) ?? "",
  }));
}

export function updateParams(
  state: EditState,
  command: UpdateParams,
): TextPatch[] {
  const { path, params } = command;
  const file = typedScript(state, path, "params");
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
      `${path} sets params with \`params.x = ...\` assignments, so it can't also have a params block. Declare them in the Code tab. Nothing was changed.`,
      path,
    );
  const block = body.find((i): i is ParamsBlock => i.kind === "ParamsBlock");
  const existing = (block?.params ?? []).map((p) => ({
    name: p.name.name,
    same: (row: ParamRow) =>
      row.type === (p.type ? slice(file, p.type.range) : "") &&
      row.value === (p.defaultValue ? slice(file, p.defaultValue.range) : null),
  }));
  const added = checkAppendOnly(params, existing, path);
  for (const row of added) {
    if (!TYPE_TEXT.test(row.type))
      throw new EditRefusal(
        "invalid",
        `"${row.type}" isn't a type a param can have. Nothing was changed.`,
        path,
      );
    if (row.value !== null && /\n/.test(row.value))
      throw new EditRefusal(
        "invalid",
        `The default of ${row.name} must be on one line. Nothing was changed.`,
        path,
      );
  }
  if (!block && !body.some((i) => i.kind === "Workflow" && i.name === null))
    throw new EditRefusal(
      "invalid",
      `Params belong to the entry workflow's script, and ${path} has no entry workflow. Open main.nf. Nothing was changed.`,
      path,
    );
  const line = (r: ParamRow) =>
    `${r.name}: ${r.type}${r.value === null ? "" : ` = ${r.value}`}`;
  if (!block) {
    const text = `params {\n${added.map((r) => `    ${line(r)}\n`).join("")}}\n`;
    return [
      {
        kind: "edit",
        path,
        edits: [declarationInsertion(file, text, PARAMS_ANCHORS)],
      },
    ];
  }
  const last = block.params.at(-1);
  const edit = appendToBlock(
    file,
    block,
    last,
    added
      .map(line)
      .join(`\n${last ? indentAt(file.text, last.range.start) : ""}`),
  );
  return [{ kind: "edit", path, edits: [edit] }];
}

/** The `path` an output declares, when it is a single `path '...'` directive; null otherwise. */
function declaredPath(
  file: ScriptSourceFile,
  o: OutputBlock["outputs"][number],
) {
  const first = o.body.statements[0];
  if (o.body.statements.length !== 1 || first?.kind !== "ExpressionStatement")
    return null;
  const text = slice(file, first.range).trim();
  const found = /^path\s*\(?\s*'([^']*)'\s*\)?$/.exec(text);
  return found ? (found[1] as string) : null;
}

export function updateOutputs(
  state: EditState,
  command: UpdateOutputs,
): TextPatch[] {
  const { path, outputs } = command;
  const file = typedScript(state, path, "outputs");
  const body = file.ast?.body ?? [];
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  if (
    body.some(
      (i) =>
        i.kind === "Unparsed" &&
        i.head?.keyword === "workflow" &&
        i.head.name === null,
    )
  )
    throw refuse(
      `The entry workflow in ${path} has code that doesn't parse. Fix it in the Code tab first.`,
    );
  const entry = body.find(
    (i): i is WorkflowDef => i.kind === "Workflow" && i.name === null,
  );
  if (!entry)
    throw refuse(
      `Outputs belong to the entry workflow, and ${path} has none. Open main.nf.`,
    );
  const block = body.find((i): i is OutputBlock => i.kind === "OutputBlock");
  const existing = (block?.outputs ?? []).map((o) => {
    const declared = declaredPath(file, o);
    return {
      name: o.name.name,
      same: (row: OutputDeclRow) =>
        row.type === (o.type ? slice(file, o.type.range) : null) &&
        (declared === null || row.path === declared),
    };
  });
  const added = checkAppendOnly(outputs, existing, path);
  const taken = namesInWorkflow(entry);
  for (const item of entry.publishers?.items ?? [])
    taken.add(item.kind === "NamedOutput" ? item.name.name : "");
  for (const row of added) {
    if (row.type !== null && !TYPE_TEXT.test(row.type))
      throw refuse(`"${row.type}" isn't a type an output can have.`);
    if (row.path === "" || /['\\\n\r]/.test(row.path))
      throw refuse(
        `"${row.path}" can't be written as a published path in the builder.`,
      );
    if (taken.has(row.name))
      throw refuse(
        `${row.name} is already used in the entry workflow. Pick another output name.`,
      );
  }
  // Nextflow needs a statement in `main:` before `publish:`, so a workflow with none gets a placeholder channel to publish
  const empty = (entry.main?.items.length ?? 0) === 0;
  const refuseStatements = (why: string) =>
    refuse(`The placeholder channel can't be added: ${why}.`);
  const placeholders: Statement[] = empty
    ? added.flatMap((r) =>
        parseStatements(
          state,
          file,
          `${r.name} = channel.empty()`,
          refuseStatements,
        ),
      )
    : [];
  const main: Section<Statement> | null = empty
    ? {
        kind: "Section",
        label: "main",
        labelRange: null,
        items: placeholders,
        range: NO_RANGE,
      }
    : entry.main;
  const published: NamedOutput[] = added.map((r) =>
    namedOutput(r.name, empty ? variable(r.name) : nullLiteral()),
  );
  const publishers: Section<NamedOutput> = entry.publishers
    ? { ...entry.publishers, items: [...entry.publishers.items, ...published] }
    : {
        kind: "Section",
        label: "publish",
        labelRange: null,
        items: published,
        range: NO_RANGE,
      };
  const reprint = reprintDeclaration(
    file,
    entry,
    { ...entry, main, publishers },
    state.parser.printer,
  );
  const declaration = (r: OutputDeclRow, indent: string) =>
    [
      `${r.name}${r.type === null ? "" : `: ${r.type}`} {`,
      `    path '${r.path}'`,
      "}",
    ].join(withEndings(file, `\n${indent}`));
  if (!block) {
    const text = `output {\n${added.map((r) => `    ${declaration(r, "    ")}\n`).join("")}}`;
    return [
      {
        kind: "edit",
        path,
        edits: [
          {
            ...reprint,
            text: `${reprint.text}${withEndings(file, `\n\n${text}`)}`,
          },
        ],
      },
    ];
  }
  // the entry workflow and the block are separate items, so their edits are sorted by position
  const last = block.outputs.at(-1);
  const indent = last ? indentAt(file.text, last.range.start) : "    ";
  const blockEdit = appendToBlock(
    file,
    block,
    last,
    added
      .map((r) => declaration(r, indent))
      .join(withEndings(file, `\n${indent}`)),
  );
  return [
    {
      kind: "edit",
      path,
      edits: [reprint, blockEdit].sort((a, b) => a.start - b.start),
    },
  ];
}
