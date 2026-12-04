// UpdateParams and UpdateOutputs (F-314, F-305, UX-12, UX-41, LA-26, LA-40, AR-21). Both take the full row list of their
// block: a row with an `origin` is an existing one, unchanged rows keep their bytes and comments, and a row that is
// missing is removed.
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
import { followParamRenames } from "./params-follow";
import { paramReads, renameParamReads } from "./params-reads";

const TYPE_TEXT = /^[A-Za-z_][A-Za-z0-9_.]*(<[^\n;{}:]*>)?\??$/;
const NO_CHANGE = "There is nothing to change: every row is already there.";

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

/**
 * Checks the rows against what the block holds: names are identifiers and unique, an `origin` names a row that is there
 * (once). Returns the rows that are new. `existing` lists the names in source order.
 */
function checkRows<R extends { origin: string | null; name: string }>(
  rows: readonly R[],
  existing: readonly string[],
  path: string,
): void {
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  const origins = new Set<string>();
  const names = new Set<string>();
  for (const r of rows) {
    if (r.origin !== null) {
      if (!existing.includes(r.origin))
        throw refuse(
          `${r.origin} isn't in the block of ${path}. Nothing was changed.`,
        );
      if (origins.has(r.origin))
        throw refuse(`${r.origin} appears twice. Nothing was changed.`);
      origins.add(r.origin);
    }
    if (!isIdentifier(r.name))
      throw refuse(
        `"${r.name}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`,
      );
    if (names.has(r.name))
      throw refuse(
        `${r.name} is already declared in ${path}. Pick another name.`,
      );
    names.add(r.name);
  }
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

const paramLine = (r: ParamRow) =>
  `${r.name}: ${r.type}${r.value === null ? "" : ` = ${r.value}`}`;

/** The edit that appends `row` to the script's params block (which must exist), as a new line after the last row. */
export function addParamEdit(file: ScriptSourceFile, row: ParamRow): TextEdit {
  const block = file.ast?.body.find(
    (i): i is ParamsBlock => i.kind === "ParamsBlock",
  );
  if (!block) throw new Error("addParamEdit needs a params block");
  return appendToBlock(file, block, block.params.at(-1), paramLine(row));
}

export function updateParams(
  state: EditState,
  command: UpdateParams,
  /** `schema: false` when the caller writes the schema itself (UpdateSchema). */
  options: { readonly schema?: boolean } = {},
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
  const old = block?.params ?? [];
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  checkRows(
    params,
    old.map((p) => p.name.name),
    path,
  );
  for (const row of params) {
    if (!TYPE_TEXT.test(row.type))
      throw refuse(
        `"${row.type}" isn't a type a param can have. Nothing was changed.`,
      );
    if (row.value !== null && /\n/.test(row.value))
      throw refuse(
        `The default of ${row.name} must be on one line. Nothing was changed.`,
      );
  }
  const sameAs = (row: ParamRow, p: (typeof old)[number]): boolean =>
    row.name === p.name.name &&
    row.type === (p.type ? slice(file, p.type.range) : "") &&
    row.value === (p.defaultValue ? slice(file, p.defaultValue.range) : null);
  const unchanged =
    old.length === params.length &&
    old.every((p, i) => {
      const row = params[i];
      return row !== undefined && row.origin === p.name.name && sameAs(row, p);
    });
  if (unchanged) throw refuse(NO_CHANGE);
  if (!block && !body.some((i) => i.kind === "Workflow" && i.name === null))
    throw refuse(
      `Params belong to the entry workflow's script, and ${path} has no entry workflow. Open main.nf. Nothing was changed.`,
    );
  const line = paramLine;
  if (!block) {
    const text = `params {\n${params.map((r) => `    ${line(r)}\n`).join("")}}\n`;
    return [
      {
        kind: "edit",
        path,
        edits: [declarationInsertion(file, text, PARAMS_ANCHORS)],
      },
    ];
  }

  // the reads a rename follows, and the ones that stop a removal
  const renames = new Map<string, string>();
  for (const r of params)
    if (r.origin !== null && r.origin !== r.name) renames.set(r.origin, r.name);
  const kept = new Set(params.flatMap((r) => (r.origin ? [r.origin] : [])));
  const removed = old.filter((p) => !kept.has(p.name.name));
  if (removed.length > 0) {
    const names = new Set(removed.map((p) => p.name.name));
    const read = paramReads(state).find((r) => names.has(r.name));
    if (read)
      throw new EditRefusal(
        "invalid",
        `${read.name} is still read in ${read.path}. Disconnect its uses first. Nothing was changed.`,
        read.path,
      );
  }
  const reads = [
    ...renameParamReads(state, renames),
    ...followParamRenames(state, renames, options),
  ];

  const nl = withEndings(file, "\n");
  const patches: { path: string; edit: TextEdit }[] = [...reads];
  if (params.length === 0) {
    patches.push({ path, edit: removalOf(file, block) });
  } else if (old.length === 0) {
    patches.push({
      path,
      edit: appendToBlock(file, block, undefined, params.map(line).join("\n")),
    });
  } else {
    // rebuild the run of rows: an unchanged row is its own text with its comments, a changed one keeps its comments, a
    // new one is a line; whatever sits between the braces and the rows is left as it is
    const first = old[0] as (typeof old)[number];
    const last = old.at(-1) as (typeof old)[number];
    const from = itemSpan(first as never).start;
    const to = itemSpan(last as never).end;
    const spans = old.map((p) => itemSpan(p as never));
    // text between rows that no row owns (a comment the parser didn't attach) can't be kept in step
    const between = spans
      .slice(1)
      .map((sp, i) =>
        file.text.slice((spans[i] as { end: number }).end, sp.start),
      )
      .join("");
    if (/\S/.test(between))
      throw refuse(
        "The params block has text between its rows the form can't keep in step. Edit it in the Code tab. Nothing was changed.",
      );
    const indent = indentAt(file.text, first.range.start);
    const text = params
      .map((row) => {
        const p = old.find((q) => q.name.name === row.origin);
        if (!p) return line(row);
        const span = itemSpan(p as never);
        if (sameAs(row, p)) return file.text.slice(span.start, span.end);
        return (
          file.text.slice(span.start, p.range.start) +
          line(row) +
          file.text.slice(p.range.end, span.end)
        );
      })
      .join(nl + indent);
    patches.push({ path, edit: { start: from, end: to, text } });
  }
  return mergeEdits(patches);
}

/** The edit that removes a block from its file, with the blank lines after it (before it, at the end of the file). */
function removalOf(
  file: ScriptSourceFile,
  block: { range: { start: number; end: number } },
): TextEdit {
  const { start, end } = itemSpan(block as never);
  let to = end;
  while (/[\r\n]/.test(file.text[to] ?? "x")) to += 1;
  if (to < file.text.length) return { start, end: to, text: "" };
  let from = start;
  while (from > 0 && /[\r\n]/.test(file.text[from - 1] ?? "x")) from -= 1;
  return {
    start: from,
    end: file.text.length,
    text: from === 0 ? "" : withEndings(file, "\n"),
  };
}

/** One `edit` patch per path with its edits in order. */
function mergeEdits(
  edits: readonly { path: string; edit: TextEdit }[],
): TextPatch[] {
  const byPath = new Map<string, TextEdit[]>();
  for (const { path, edit } of edits)
    byPath.set(path, [...(byPath.get(path) ?? []), edit]);
  return [...byPath].map(([path, list]) => ({
    kind: "edit",
    path,
    edits: [...list].sort((a, b) => a.start - b.start),
  }));
}

/** The `path` an output declares, when it is a single `path '...'` directive; null otherwise. */
export function declaredPath(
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
  const old = block?.outputs ?? [];
  checkRows(
    outputs,
    old.map((o) => o.name.name),
    path,
  );
  const decl = (name: string) => old.find((o) => o.name.name === name);
  // an existing row is the same when nothing but its published path could differ and that is what it was
  const sameAs = (row: OutputDeclRow, o: (typeof old)[number]): boolean => {
    const declared = declaredPath(file, o);
    return (
      row.name === o.name.name &&
      row.type === (o.type ? slice(file, o.type.range) : null) &&
      (declared === null || row.path === declared)
    );
  };
  const rows = outputs.map((row) => {
    const o = row.origin === null ? undefined : decl(row.origin);
    return { row, o };
  });
  const kept = new Set(outputs.flatMap((r) => (r.origin ? [r.origin] : [])));
  const removed = old.filter((o) => !kept.has(o.name.name));
  const added = rows.filter((r) => r.o === undefined).map((r) => r.row);
  const changed = rows.filter((r) => r.o !== undefined && !sameAs(r.row, r.o));
  if (removed.length === 0 && added.length === 0 && changed.length === 0)
    throw refuse(NO_CHANGE);
  // a name an output gives up is free for another; the rest must not clash with what the workflow already uses
  const taken = namesInWorkflow(entry);
  for (const item of entry.publishers?.items ?? [])
    taken.add(item.kind === "NamedOutput" ? item.name.name : "");
  for (const o of old) taken.delete(o.name.name);
  for (const { row, o } of rows) {
    if (row.type !== null && row.type !== "" && !TYPE_TEXT.test(row.type))
      throw refuse(`"${row.type}" isn't a type an output can have.`);
    const declared = o ? declaredPath(file, o) : "";
    if (
      (o === undefined || declared !== null) &&
      (row.path === "" || /['\\\n\r]/.test(row.path))
    )
      throw refuse(
        `"${row.path}" can't be written as a published path in the builder.`,
      );
    if (taken.has(row.name))
      throw refuse(
        `${row.name} is already used in the entry workflow. Pick another output name.`,
      );
  }
  const renames = new Map<string, string>();
  for (const { row, o } of rows)
    if (o !== undefined && row.name !== o.name.name)
      renames.set(o.name.name, row.name);

  // the entry workflow: a placeholder channel for a first output, publish entries added, renamed and removed
  // Nextflow needs a statement in `main:` before `publish:`, so a workflow with none gets a placeholder channel to publish
  const empty = (entry.main?.items.length ?? 0) === 0 && added.length > 0;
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
  const goneNames = new Set(removed.map((o) => o.name.name));
  const dropped = (entry.publishers?.items ?? []).filter((i) =>
    goneNames.has(i.name.name),
  );
  const published: NamedOutput[] = added.map((r) =>
    namedOutput(r.name, empty ? variable(r.name) : nullLiteral()),
  );
  const items: NamedOutput[] = [
    ...(entry.publishers?.items ?? [])
      .filter((i) => !goneNames.has(i.name.name))
      .map((i) =>
        renames.has(i.name.name)
          ? {
              ...i,
              name: { ...i.name, name: renames.get(i.name.name) as string },
            }
          : i,
      ),
    ...published,
  ];
  const publishers: Section<NamedOutput> | null =
    items.length === 0
      ? null
      : entry.publishers
        ? { ...entry.publishers, items }
        : {
            kind: "Section",
            label: "publish",
            labelRange: null,
            items,
            range: NO_RANGE,
          };
  const entryChanged =
    empty ||
    added.length > 0 ||
    removed.length > 0 ||
    renames.size > 0 ||
    (entry.publishers !== null && publishers === null);
  const reprint = entryChanged
    ? reprintDeclaration(
        file,
        entry,
        { ...entry, main, publishers },
        state.parser.printer,
        dropped,
      )
    : null;
  const declaration = (r: OutputDeclRow, indent: string) =>
    [
      `${r.name}${r.type === null || r.type === "" ? "" : `: ${r.type}`} {`,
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
            ...(reprint as TextEdit),
            text: `${(reprint as TextEdit).text}${withEndings(file, `\n\n${text}`)}`,
          },
        ],
      },
    ];
  }
  // the entry workflow and the block are separate items, so their edits are sorted by position
  const edits: TextEdit[] = reprint ? [reprint] : [];
  const last = block.outputs.at(-1);
  if (outputs.length === 0) {
    edits.push(removalOf(file, block));
  } else if (removed.length === 0 && changed.length === 0 && added.length > 0) {
    const indent = last ? indentAt(file.text, last.range.start) : "    ";
    edits.push(
      appendToBlock(
        file,
        block,
        last,
        added
          .map((r) => declaration(r, indent))
          .join(withEndings(file, `\n${indent}`)),
      ),
    );
  } else {
    // declarations in place: a removed one goes with its comments, a changed one has its head or path rewritten
    const spans = old.map((o) => itemSpan(o as never));
    const nl = withEndings(file, "\n");
    const indent = old[0] ? indentAt(file.text, old[0].range.start) : "    ";
    const texts = old.map((o, i) => {
      const found = rows.find((r) => r.o === o);
      const span = spans[i] as { start: number; end: number };
      if (!found) return null;
      const { row } = found;
      if (sameAs(row, o)) return file.text.slice(span.start, span.end);
      return rewriteOutput(file, o, row, span, refuse);
    });
    const keepTexts = texts.filter((t): t is string => t !== null);
    const addedTexts = added.map((r) => declaration(r, indent));
    const firstSpan = spans[0] as { start: number; end: number };
    const lastSpan = spans.at(-1) as { start: number; end: number };
    const between = spans
      .slice(1)
      .map((sp, i) =>
        file.text.slice((spans[i] as { end: number }).end, sp.start),
      )
      .join("");
    if (/\S/.test(between))
      throw refuse(
        "The output block has text between its declarations the form can't keep in step. Edit it in the Code tab. Nothing was changed.",
      );
    edits.push({
      start: firstSpan.start,
      end: lastSpan.end,
      text: [...keepTexts, ...addedTexts].join(nl + indent),
    });
  }
  return [
    { kind: "edit", path, edits: edits.sort((a, b) => a.start - b.start) },
  ];
}

/** An output declaration with the row's name, type and path, the rest of its text and its comments kept. */
function rewriteOutput(
  file: ScriptSourceFile,
  o: OutputBlock["outputs"][number],
  row: OutputDeclRow,
  span: { start: number; end: number },
  refuse: (why: string) => EditRefusal,
): string {
  const head = slice(file, {
    start: o.name.range.start,
    end: o.body.range.start,
  });
  if (!/^[A-Za-z_]\w*\s*(:[^{}]*)?$/.test(head))
    throw refuse(
      `${o.name.name} is written in a way the form can't change. Edit it in the Code tab. Nothing was changed.`,
    );
  const type = row.type === null || row.type === "" ? "" : `: ${row.type}`;
  let bodyText = slice(file, o.body.range);
  const declared = declaredPath(file, o);
  if (declared !== null && row.path !== declared)
    bodyText = bodyText.replace(/'[^']*'/, () => `'${row.path}'`);
  return (
    file.text.slice(span.start, o.name.range.start) +
    `${row.name}${type} ` +
    bodyText +
    file.text.slice(o.body.range.end, span.end)
  );
}

/** The edit that renames the entry workflow's `publish:` entries (old name to new), or null when none changes. */
export function renamePublishEntries(
  state: EditState,
  file: ScriptSourceFile,
  renames: ReadonlyMap<string, string>,
): TextEdit | null {
  const entry = file.ast?.body.find(
    (i): i is WorkflowDef => i.kind === "Workflow" && i.name === null,
  );
  const items = entry?.publishers?.items ?? [];
  if (!entry?.publishers || !items.some((i) => renames.has(i.name.name)))
    return null;
  const renamed = items.map((i) =>
    renames.has(i.name.name)
      ? { ...i, name: { ...i.name, name: renames.get(i.name.name) as string } }
      : i,
  );
  return reprintDeclaration(
    file,
    entry,
    { ...entry, publishers: { ...entry.publishers, items: renamed } },
    state.parser.printer,
  );
}
