// UpdateDeclaration (F-303, UX-41, UX-44, AR-21): the Configure form's rows become the declaration's parts. Unchanged
// rows keep their nodes and comments; new and changed rows are written as text, parsed by the pack and detached; the
// declaration is reprinted (LA-45) and refused if that would lose a comment.
import {
  type AstNode,
  type Comment,
  childFields,
  childNodes,
  type Declaration,
  type DocContent,
  docTextProblem,
  type FieldProblem,
  type FormField,
  isAstNode,
  type MethodCall,
  NO_RANGE,
  parseDocComment,
  printDocComment,
  removeDocEntry,
  renameDocEntry,
  type ScriptSourceFile,
  type Section,
  type TextEdit,
  type TextPatch,
  type TypedProcess,
  type TypedProcessForm,
  type UpdateDeclaration,
  unnamedReturn,
  walk,
} from "@nf-builder/lang-core";
import { formChanged, inputOrigins } from "../../form/form-diff";
import { docComment, processForm } from "../../form/read-process";
import {
  FORM_PROCESS,
  formSource,
  type RowChanges,
  rowChanges,
} from "../../form/write-rows";
import type { EditState } from "../apply";
import { processCalls, remapArguments } from "../call-sites";
import { isIdentifier } from "../names";
import { identifier, replaceNode, variable } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";

const COMMENT_SLOTS = [
  "leadingComments",
  "trailingComments",
  "danglingComments",
] as const;

/** A copy of `node` and everything under it with `NO_RANGE`, so the printer lays it out freshly (ADR 0032). */
function detach<T extends AstNode>(node: T): T {
  const copy = { ...node, range: NO_RANGE } as unknown as Record<
    string,
    unknown
  >;
  for (const [key, value] of childFields(node)) {
    if (Array.isArray(value))
      copy[key] = value.map((v) => (isAstNode(v) ? detach(v) : v));
    else if (isAstNode(value)) copy[key] = detach(value);
    else if (key.endsWith("Range") && typeof value === "object" && value)
      copy[key] = NO_RANGE;
  }
  for (const slot of COMMENT_SLOTS) {
    const comments = node[slot];
    if (comments) copy[slot] = comments.map((c) => ({ ...c, range: NO_RANGE }));
  }
  return copy as unknown as T;
}

/** The comment slots of `from` on `node`. */
function carry<T extends AstNode>(node: T, from: AstNode | undefined): T {
  if (!from) return node;
  const copy = { ...node } as unknown as Record<string, unknown>;
  for (const slot of COMMENT_SLOTS) if (from[slot]) copy[slot] = from[slot];
  return copy as unknown as T;
}

/** A node that only holds comments, to say they may go (`reprintDeclaration`'s `removed`). */
const holder = (comments: readonly Comment[]): AstNode => ({
  kind: "CommentHolder",
  range: NO_RANGE,
  leadingComments: comments,
});

const invalidName = (name: string): string =>
  `"${name}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`;

const problem = (
  section: FormField["section"],
  row: number | null,
  part: string | null,
  message: string,
): FieldProblem => ({ field: { section, row, part }, message });

/** What can be said about the form without parsing it. */
function checkForm(
  form: TypedProcessForm,
  changes: RowChanges,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const seen = new Set<string>();
  const docProblem = docTextProblem(form.description, true);
  if (docProblem) out.push(problem("description", null, null, docProblem));
  form.inputs.forEach((row, i) => {
    const text =
      row.kind === "named" ? docTextProblem(row.description, false) : null;
    if (text) out.push(problem("inputs", i, "description", text));
  });
  form.outputs.forEach((row, i) => {
    const text = docTextProblem(row.description, false);
    if (text) out.push(problem("outputs", i, "description", text));
  });
  form.inputs.forEach((row, i) => {
    if (row.kind !== "named" || !changes.rows.inputs[i]) {
      if (row.kind === "named") seen.add(row.name);
      return;
    }
    if (!isIdentifier(row.name))
      out.push(problem("inputs", i, "name", invalidName(row.name)));
    else if (seen.has(row.name))
      out.push(
        problem(
          "inputs",
          i,
          "name",
          `Another input is already called ${row.name}.`,
        ),
      );
    seen.add(row.name);
    if (row.type.trim() === "")
      out.push(problem("inputs", i, "type", "Enter a type, for example Path"));
  });
  form.outputs.forEach((row, i) => {
    if (!changes.rows.outputs[i]) return;
    if (row.name === "" && form.outputs.length > 1)
      out.push(problem("outputs", i, "name", "Name this output."));
    else if (row.name !== "" && !isIdentifier(row.name))
      out.push(problem("outputs", i, "name", invalidName(row.name)));
    if (row.value.trim() === "")
      out.push(
        problem(
          "outputs",
          i,
          "value",
          row.mode === "expression"
            ? `Enter a value for ${row.name === "" ? "the output" : row.name}.`
            : row.mode === "string"
              ? "Enter a value"
              : "Enter a file name or pattern",
        ),
      );
  });
  form.directives.forEach((row, i) => {
    if (row.kind !== "named" || !changes.rows.directives[i]) return;
    if (!isIdentifier(row.name))
      out.push(
        problem(
          "directives",
          i,
          "name",
          `"${row.name}" isn't a valid directive name.`,
        ),
      );
    else if (row.args.trim() === "")
      out.push(
        problem(
          "directives",
          i,
          "args",
          row.mode === "string"
            ? "Enter a value"
            : `Enter a value for ${row.name}.`,
        ),
      );
  });
  form.stage.forEach((row, i) => {
    if (!changes.rows.stage[i]) return;
    if (!isIdentifier(row.directive))
      out.push(problem("stage", i, "directive", "Pick a stage directive."));
    else if (row.args.trim() === "")
      out.push(
        problem("stage", i, "args", `Enter a value for ${row.directive}.`),
      );
  });
  form.topics.forEach((row, i) => {
    if (row.kind !== "emit" || !changes.rows.topics[i]) return;
    if (row.value.trim() === "")
      out.push(
        problem(
          "topics",
          i,
          "value",
          row.mode === "string"
            ? "Enter a value"
            : "Enter a value for the topic.",
        ),
      );
    if (row.topic.trim() === "")
      out.push(problem("topics", i, "topic", "Enter a topic name."));
  });
  if (changes.script && form.script.text.trim() === "")
    out.push(problem("script", null, "text", "Enter the script."));
  if (changes.stub && form.stub !== null && form.stub.trim() === "")
    out.push(problem("stub", null, "text", "Enter the stub or remove it."));
  return out;
}

const refuse = (fields: readonly FieldProblem[], path: string): never => {
  const first = fields[0]?.message ?? "The form has a problem.";
  throw new EditRefusal(
    "invalid",
    `${first} Nothing was changed.`,
    path,
    [],
    fields,
  );
};

/** Rebuilds a section from its rows: kept rows are the original items, the others the parsed ones. */
function rebuild<T extends AstNode>(
  original: Section<T> | null,
  parsed: Section<T> | null,
  rows: readonly { origin: number | null; keep: boolean }[],
  removed: AstNode[],
): Section<T> | null {
  const items = original?.items ?? [];
  const fresh = parsed?.items ?? [];
  const used = new Set<number>();
  let next = 0;
  const out: T[] = [];
  for (const row of rows) {
    if (row.keep && row.origin !== null) {
      used.add(row.origin);
      out.push(items[row.origin] as T);
    } else {
      const node = fresh[next++];
      if (!node)
        throw new EditRefusal(
          "internal",
          "The form's rows didn't parse as expected.",
        );
      out.push(
        carry(
          detach(node),
          row.origin === null ? undefined : items[row.origin],
        ),
      );
    }
  }
  items.forEach((item, i) => {
    if (!used.has(i)) removed.push(item);
  });
  if (out.length === 0) {
    if (original) removed.push(original);
    return null;
  }
  if (original) return { ...original, items: out };
  if (!parsed) return null;
  return { ...detach(parsed), items: out };
}

/** A whole section replaced by the parsed one's items; the original's items may go. */
function swap<T extends AstNode>(
  original: Section<T> | null,
  parsed: Section<T> | null,
  removed: AstNode[],
): Section<T> | null {
  if (!parsed)
    throw new EditRefusal(
      "internal",
      "The form's text didn't parse as a section.",
    );
  const items = parsed.items.map((i) => detach(i));
  if (!original) return { ...detach(parsed), items };
  removed.push(...original.items);
  return { ...original, items };
}

/** A kept tag that names an input or output: `@param x text` or `@return x text`. */
const keptTag = (
  line: string,
): { kind: "param" | "return"; name: string; text: string } | null => {
  const m = /^@(param|returns?)\s+(\w+)\s*([\s\S]*)$/.exec(line);
  return m
    ? {
        kind: m[1] === "param" ? "param" : "return",
        name: m[2] as string,
        text: (m[3] ?? "").replace(/\s*\n\s*/g, " ").trim(),
      }
    : null;
};

/**
 * What the form says the doc comment holds (ADR 0072): the text, a tag per described row, and the tags it keeps. A kept
 * tag that names a row now (an orphan the row was renamed onto) is dropped, and its text is the row's when the row has
 * none, so no name has two tags.
 */
function docContent(form: TypedProcessForm): DocContent {
  const kept = form.docKept.map((line) => ({ line, tag: keptTag(line) }));
  const own = (kind: "param" | "return", name: string, text: string): string =>
    text !== ""
      ? text
      : (kept.find((k) => k.tag?.kind === kind && k.tag.name === name)?.tag
          ?.text ?? "");
  const params = form.inputs.flatMap((row) =>
    row.kind === "named"
      ? [{ name: row.name, text: own("param", row.name, row.description) }]
      : [],
  );
  const returns = form.outputs.map((row) => ({
    name: row.name === "" ? null : row.name,
    text:
      row.name === ""
        ? row.description
        : own("return", row.name, row.description),
  }));
  const taken = (kind: "param" | "return", name: string): boolean =>
    kind === "param"
      ? params.some((p) => p.name === name)
      : returns.some((r) => r.name === name);
  return {
    description: form.description,
    params,
    returns,
    kept: kept
      .filter((k) => !(k.tag && taken(k.tag.kind, k.tag.name)))
      .map((k) => k.line),
  };
}

/** Whether the form changes what the comment says: its text, a row's description, or the kept tags. A rename or removal alone doesn't: the tag follows it in place. */
function docEdited(
  original: TypedProcessForm,
  form: TypedProcessForm,
): boolean {
  if (
    form.description !== original.description ||
    JSON.stringify(form.docKept) !== JSON.stringify(original.docKept)
  )
    return true;
  const changed = (
    rows: readonly {
      origin: number | null;
      kind?: string;
      description?: string;
    }[],
    before: readonly { origin: number | null; description?: string }[],
  ): boolean =>
    rows.some((row) => {
      if (row.kind === "code") return false;
      const was = before.find((r) => r.origin === row.origin);
      return (row.description ?? "") !== (was?.description ?? "");
    });
  return (
    changed(form.inputs, original.inputs) ||
    changed(form.outputs, original.outputs)
  );
}

/**
 * The comment with each renamed input and output's tag renamed, and each removed one's tag removed, in place and in
 * either style (LA-52). Null when nothing is left to say. Undefined when the tags can't follow in place: the renames
 * overlap (a swap, or a new name any tag already has) or an unnamed output got a name; the caller then writes the
 * whole comment.
 */
function followRenames(
  text: string,
  original: TypedProcessForm,
  form: TypedProcessForm,
): string | null | undefined {
  type Tag = {
    kind: "param" | "return";
    from: string | null;
    to: string | null;
  };
  const doc = parseDocComment(text);
  const unnamed = unnamedReturn(
    doc,
    original.outputs.map((r) => r.name),
  );
  const tags: Tag[] = [];
  for (const row of original.inputs) {
    if (row.kind !== "named") continue;
    const now = form.inputs.find((r) => r.origin === row.origin);
    tags.push({
      kind: "param",
      from: row.name,
      to: now?.kind === "named" ? now.name : null,
    });
  }
  for (const row of original.outputs) {
    const now = form.outputs.find((r) => r.origin === row.origin);
    if (row.name === "") {
      if (!unnamed) continue;
      if (now && now.name !== "") return undefined;
      if (!now) tags.push({ kind: "return", from: unnamed.name, to: null });
      continue;
    }
    tags.push({ kind: "return", from: row.name, to: now ? now.name : null });
  }
  const moving = tags.filter((t) => t.to !== t.from);
  for (const kind of ["param", "return"] as const) {
    const existing = new Set(
      (kind === "param" ? doc.params : doc.returns).map((e) => e.name),
    );
    const targets = moving
      .filter((t) => t.kind === kind && t.to !== null && t.to !== "")
      .map((t) => t.to as string);
    if (
      new Set(targets).size !== targets.length ||
      targets.some((to) => existing.has(to))
    )
      return undefined;
  }
  let result: string | null = text;
  for (const t of moving) {
    if (result === null) break;
    result =
      t.to === null || t.to === ""
        ? removeDocEntry(result, t.kind, t.from)
        : t.from === null
          ? result
          : renameDocEntry(result, t.kind, t.from, t.to);
  }
  return result;
}

/** The text of the doc comment after the edit, null for none (ADR 0072). */
function nextDoc(
  doc: Comment | null,
  original: TypedProcessForm,
  form: TypedProcessForm,
): string | null {
  if (!docEdited(original, form) && doc !== null) {
    const followed = followRenames(doc.text, original, form);
    if (followed !== undefined) return followed;
  }
  return !docEdited(original, form) && doc === null
    ? null
    : printDocComment(docContent(form));
}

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
  if (declaration.kind !== "Process" || !declaration.typed)
    throw new EditRefusal(
      "invalid",
      `${name} isn't a typed process, so the form can't edit it.`,
      path,
    );
  if (form.kind !== "typedProcess")
    throw new EditRefusal(
      "invalid",
      "That form is not for a typed process.",
      path,
    );
  const file = model.source as ScriptSourceFile;
  const process: TypedProcess = declaration;
  const original = processForm(file, process, state.catalogue);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted = { ...form, name: original.name };
  if (!formChanged(original, wanted)) return [];

  const changes = rowChanges(original, wanted);
  const checked = checkForm(wanted, changes);
  if (checked.length > 0) refuse(checked, path);

  const { text, lines } = formSource(wanted, changes);
  const parse = state.parser.parseScript(text);
  if (parse.problems.length > 0) {
    const fields: FieldProblem[] = [];
    for (const p of parse.problems) {
      // a problem often shows up on a later line (an unclosed bracket): the nearest row above it is the likeliest culprit
      let at = p.line;
      while (at > 0 && !lines.has(at)) at -= 1;
      const field = lines.get(at);
      if (field)
        fields.push({
          field: {
            ...field,
            part: field.part ?? partOf(field),
          },
          message: p.message,
        });
    }
    if (fields.length === 0)
      throw new EditRefusal(
        "invalid",
        `${parse.problems[0]?.message}. Nothing was changed.`,
        path,
      );
    refuse(fields, path);
  }
  const synthetic = parse.ast?.body.find(
    (i): i is TypedProcess =>
      i.kind === "Process" && i.name.name === FORM_PROCESS,
  );
  if (!synthetic)
    throw new EditRefusal(
      "internal",
      "The form didn't parse as a process.",
      path,
    );

  // an input renamed in the form is renamed in the rows the user didn't touch (F-303 point 4)
  const renames = new Map<string, string>();
  wanted.inputs.forEach((row, i) => {
    if (row.kind !== "named" || row.origin === null || !changes.rows.inputs[i])
      return;
    const before = original.inputs.find((r) => r.origin === row.origin);
    if (before?.kind === "named" && before.name !== row.name)
      renames.set(before.name, row.name);
  });
  const untouched = <T extends AstNode>(
    node: T | null,
    kept: boolean,
  ): T | null =>
    node && kept && renames.size > 0 ? renameUses(node, renames) : node;
  const keepRows = <T extends AstNode>(
    section: Section<T> | null,
    key: keyof RowChanges["rows"],
  ): Section<T> | null => {
    if (!section || renames.size === 0) return section;
    const keptOrigins = new Set(
      (wanted[key] as readonly { origin: number | null }[])
        .map((r) => r.origin)
        .filter((o, i) => o !== null && !changes.rows[key][i]),
    );
    return {
      ...section,
      items: section.items.map((item, i) =>
        keptOrigins.has(i) ? renameUses(item, renames) : item,
      ),
    };
  };
  const base: TypedProcess = {
    ...process,
    directives: keepRows(process.directives, "directives"),
    stage: keepRows(process.stage, "stage"),
    outputs: keepRows(process.outputs, "outputs"),
    topics: keepRows(process.topics, "topics"),
    when: untouched(process.when, true),
    exec: untouched(process.exec, !changes.script),
    stub: untouched(process.stub, !changes.stub),
  };
  const removed: AstNode[] = [];
  const keep = (section: keyof RowChanges["rows"]) =>
    (wanted[section] as readonly { origin: number | null }[]).map((r, i) => ({
      origin: r.origin,
      keep: r.origin !== null && !changes.rows[section][i],
    }));
  const exec = changes.script
    ? swap(base.exec, synthetic.exec, removed)
    : base.exec;
  let stub = base.stub;
  if (wanted.stub === null) {
    if (base.stub) removed.push(base.stub);
    stub = null;
  } else if (changes.stub) stub = swap(base.stub, synthetic.stub, removed);

  let leading = process.leadingComments;
  const doc = docComment(process);
  const docNext = nextDoc(doc, original, wanted);
  if ((doc?.text ?? null) !== docNext) {
    const rest = (leading ?? []).filter((c) => c !== doc);
    if (doc) removed.push(holder([doc]));
    leading =
      docNext === null
        ? rest
        : [
            ...rest,
            { kind: "doc", text: docNext, range: NO_RANGE, ownLine: true },
          ];
  }

  const updated: TypedProcess = {
    ...base,
    directives: rebuild(
      base.directives,
      synthetic.directives,
      keep("directives"),
      removed,
    ),
    inputs: rebuild(base.inputs, synthetic.inputs, keep("inputs"), removed),
    stage: rebuild(base.stage, synthetic.stage, keep("stage"), removed),
    outputs: rebuild(base.outputs, synthetic.outputs, keep("outputs"), removed),
    topics: rebuild(base.topics, synthetic.topics, keep("topics"), removed),
    exec,
    stub,
    ...(leading ? { leadingComments: leading } : {}),
  };
  const edit = reprintDeclaration(
    file,
    process,
    updated,
    state.parser.printer,
    removed,
  );
  return mergePatches([
    { path, edit },
    ...callSiteEdits(
      state,
      path,
      name,
      inputOrigins(wanted),
      process.inputs?.items.length ?? 0,
      outputRenames(original, wanted),
    ),
  ]);
}

/** The outputs renamed in the form, old name to new, when the process has two or more before and after: a sole output is read without its name. */
function outputRenames(
  original: TypedProcessForm,
  form: TypedProcessForm,
): Map<string, string> {
  const out = new Map<string, string>();
  if (original.outputs.length < 2 || form.outputs.length < 2) return out;
  for (const row of form.outputs) {
    const before = original.outputs.find(
      (r) => r.origin !== null && r.origin === row.origin,
    );
    if (
      before &&
      before.name !== "" &&
      row.name !== "" &&
      before.name !== row.name
    )
      out.set(before.name, row.name);
  }
  return out;
}

/**
 * `item` with every read of a renamed output changed: `r.old` where `r = CALL(...)`, `CALL(...).old`, and the legacy
 * `NAME.out.old` and `CALL(...).out.old`. `item` is the original top-level item; `current` the copy being edited, whose
 * nodes are shared with it; `locals` the names the file calls the process by.
 */
function renameReads(
  current: AstNode,
  calls: readonly MethodCall[],
  renames: ReadonlyMap<string, string>,
  item: AstNode,
  locals: ReadonlySet<string>,
): AstNode {
  const called = new Set<AstNode>(calls);
  // variables the item assigns a call's result to
  const holders = new Set<string>();
  const reads: AstNode[] = [];
  walk(item, (n) => {
    const r = n as unknown as Record<string, unknown>;
    if (
      (n.kind === "Assignment" && called.has(r.value as AstNode)) ||
      (n.kind === "VariableDeclaration" && called.has(r.initializer as AstNode))
    ) {
      const target =
        n.kind === "Assignment" ? [r.target] : (r.targets as AstNode[]);
      for (const t of target as { kind: string; name?: unknown }[]) {
        const id = t.name as string | { name: string } | undefined;
        if (typeof id === "string") holders.add(id);
        else if (id) holders.add(id.name);
      }
    }
    return undefined;
  });
  walk(item, (n) => {
    if (n.kind !== "Property") return undefined;
    const { object, property } = n as unknown as {
      object: AstNode & { name?: string };
      property: { kind: string; name?: string };
    };
    if (property.kind !== "Identifier" || !renames.has(property.name as string))
      return undefined;
    // `X.out.old`: the legacy read through the process name
    const legacy =
      object.kind === "Property" &&
      (object as unknown as { property: { name?: string } }).property.name ===
        "out"
        ? (object as unknown as { object: AstNode & { name?: string } }).object
        : null;
    if (
      called.has(object) ||
      (object.kind === "Variable" && holders.has(object.name as string)) ||
      (legacy !== null &&
        (called.has(legacy) ||
          (legacy.kind === "Variable" && locals.has(legacy.name as string))))
    )
      reads.push(property as unknown as AstNode);
    return undefined;
  });
  let result = current;
  for (const id of reads)
    result = replaceNode(
      result,
      id,
      identifier(
        renames.get((id as unknown as { name: string }).name) as string,
      ),
    );
  return result;
}

/** One `edit` patch per path, its edits in order. */
export function mergePatches(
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

/** The edits that make every call of the process pass what its changed inputs take (ADR 0039). */
export function callSiteEdits(
  state: EditState,
  path: string,
  name: string,
  origins: readonly (number | null)[],
  inputCount: number,
  outputs: ReadonlyMap<string, string>,
  fix = "change its inputs in the Code tab",
): { path: string; edit: TextEdit }[] {
  const inputsSame =
    origins.length === inputCount && origins.every((o, i) => o === i);
  if (inputsSame && outputs.size === 0) return [];
  const sites = processCalls(state.model, path, name);
  const piped = sites.find((s) => s.call === null);
  if (piped && !inputsSame)
    throw new EditRefusal(
      "invalid",
      `${name} is called with a pipe in ${piped.path}; ${fix}. Nothing was changed.`,
      piped.path,
    );
  const out: { path: string; edit: TextEdit }[] = [];
  const items = new Map<AstNode, { path: string; calls: MethodCall[] }>();
  for (const site of sites) {
    if (site.call === null) continue;
    const entry = items.get(site.item) ?? { path: site.path, calls: [] };
    entry.calls.push(site.call as MethodCall);
    items.set(site.item, entry);
  }
  for (const [item, { path: callerPath, calls }] of items) {
    const file = state.model.file(callerPath)?.source as ScriptSourceFile;
    const removed: AstNode[] = [];
    let updated: AstNode = item;
    if (!inputsSame)
      for (const call of calls) {
        const args = remapArguments(call, origins);
        const kept = new Set<unknown>(args);
        removed.push(...call.args.filter((a) => !kept.has(a)));
        updated = replaceNode(updated, call, { ...call, args } as MethodCall);
      }
    if (outputs.size > 0) {
      const names = new Set(
        sites.filter((s) => s.path === callerPath).map((s) => s.localName),
      );
      updated = renameReads(updated, calls, outputs, item, names);
    }
    out.push({
      path: callerPath,
      edit: reprintDeclaration(
        file,
        item as Declaration,
        updated as Declaration,
        state.parser.printer,
        removed,
      ),
    });
  }
  return out;
}

/** The part of a row a parse problem is about, when the row is one line: its value is the likeliest culprit. */
function partOf(field: FormField): string | null {
  switch (field.section) {
    case "outputs":
    case "topics":
      return "value";
    case "directives":
    case "stage":
      return "args";
    case "inputs":
      return "type";
    default:
      return null;
  }
}

/** The names a `Block` or `Section` of statements declares itself, not counting those inside closures. */
function declaredIn(statements: readonly AstNode[]): string[] {
  const names: string[] = [];
  for (const statement of statements)
    walk(statement, (n) => {
      if (n.kind === "Closure") return false;
      if (n.kind === "VariableDeclaration")
        for (const t of (
          n as unknown as { targets: { name: { name: string } }[] }
        ).targets)
          names.push(t.name.name);
      return undefined;
    });
  return names;
}

/** The names a node introduces for what is inside it: a closure's parameters and locals, a block's or section's locals. */
function introduced(node: AstNode): string[] {
  const n = node as unknown as {
    params?: readonly { name: { name: string } }[] | null;
    body?: unknown;
    statements?: readonly AstNode[];
    items?: readonly AstNode[];
  };
  switch (node.kind) {
    case "Closure":
      return [
        ...(n.params ?? []).map((p) => p.name.name),
        ...declaredIn(n.body as readonly AstNode[]),
      ];
    case "Block":
      return declaredIn(n.statements ?? []);
    case "Section":
      return declaredIn(n.items ?? []);
    default:
      return [];
  }
}

/** `node` with each `Variable` named in `renames` renamed, except where a closure parameter or a local shadows it; the node itself when it reads none. */
function renameUses<T extends AstNode>(
  node: T,
  renames: ReadonlyMap<string, string>,
): T {
  const found: AstNode[] = [];
  const visit = (n: AstNode, active: ReadonlyMap<string, string>): void => {
    let scope = active;
    const hidden = introduced(n).filter((name) => active.has(name));
    if (hidden.length > 0) {
      scope = new Map(active);
      for (const name of hidden) (scope as Map<string, string>).delete(name);
    }
    if (
      n.kind === "Variable" &&
      scope.has((n as unknown as { name: string }).name)
    )
      found.push(n);
    for (const child of childNodes(n)) visit(child, scope);
  };
  visit(node, renames);
  let result: AstNode = node;
  for (const v of found) {
    const next = variable(
      renames.get((v as unknown as { name: string }).name) as string,
    );
    result = replaceNode(result, v, carry(next, v));
  }
  return result as T;
}
