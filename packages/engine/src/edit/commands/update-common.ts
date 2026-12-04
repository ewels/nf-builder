// What UpdateDeclaration shares between the kinds it edits (F-303, F-316): detaching and carrying nodes, rebuilding
// sections, shadow-aware renames of uses, and the edits to call sites.
import {
  type AstNode,
  type Comment,
  childFields,
  childNodes,
  type Declaration,
  type FieldProblem,
  type FormField,
  isAstNode,
  type MethodCall,
  NO_RANGE,
  type ScriptSourceFile,
  type Section,
  type TextEdit,
  type TextPatch,
  walk,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import {
  declarationCalls,
  legacyOutAccesses,
  outputReads,
  remapArguments,
  rewriteReads,
  sitesByItem,
} from "../call-sites";
import { replaceNode, variable } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";

const COMMENT_SLOTS = [
  "leadingComments",
  "trailingComments",
  "danglingComments",
] as const;

/** A copy of `node` and everything under it with `NO_RANGE`, so the printer lays it out freshly (ADR 0032). */
export function detach<T extends AstNode>(node: T): T {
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
export function carry<T extends AstNode>(
  node: T,
  from: AstNode | undefined,
): T {
  if (!from) return node;
  const copy = { ...node } as unknown as Record<string, unknown>;
  for (const slot of COMMENT_SLOTS) if (from[slot]) copy[slot] = from[slot];
  return copy as unknown as T;
}

/** A node that only holds comments, to say they may go (`reprintDeclaration`'s `removed`). */
export const holder = (comments: readonly Comment[]): AstNode => ({
  kind: "CommentHolder",
  range: NO_RANGE,
  leadingComments: comments,
});

export const invalidName = (name: string): string =>
  `"${name}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`;

export const problem = (
  section: FormField["section"],
  row: number | null,
  part: string | null,
  message: string,
): FieldProblem => ({ field: { section, row, part }, message });

export const refuse = (
  fields: readonly FieldProblem[],
  path: string,
): never => {
  const first = fields[0]?.message ?? "The form has a problem.";
  throw new EditRefusal(
    "invalid",
    `${first} Nothing was changed.`,
    path,
    [],
    fields,
  );
};

/**
 * Refuses with the parse problems of a form's synthetic script, each on the row its line came from (`lines`); a problem
 * often shows up on a later line (an unclosed bracket), so the nearest row above it is the likeliest culprit. Does
 * nothing when there are none.
 */
export function refuseParseProblems(
  problems: readonly { readonly line: number; readonly message: string }[],
  lines: ReadonlyMap<number, FormField>,
  partOf: (field: FormField) => string | null,
  path: string,
): void {
  if (problems.length === 0) return;
  const fields: FieldProblem[] = [];
  for (const p of problems) {
    let at = p.line;
    while (at > 0 && !lines.has(at)) at -= 1;
    const field = lines.get(at);
    if (field)
      fields.push({
        field: { ...field, part: field.part ?? partOf(field) },
        message: p.message,
      });
  }
  if (fields.length === 0)
    throw new EditRefusal(
      "invalid",
      `${problems[0]?.message}. Nothing was changed.`,
      path,
    );
  refuse(fields, path);
}

/** Rebuilds a section from its rows: kept rows are the original items, the others the parsed ones. */
export function rebuild<T extends AstNode>(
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
export function swap<T extends AstNode>(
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

/** The edits that make every call of the process or workflow pass what its changed inputs take, and every read of an output follow the outputs' renames and collapses (ADR 0039, F-316). */
export function callSiteEdits(
  state: EditState,
  path: string,
  name: string,
  changes: CallSiteChanges,
): { path: string; edit: TextEdit }[] {
  const { origins, inputCount, outputs } = changes;
  const collapse = changes.collapse ?? new Set<string>();
  const inputsSame =
    origins.length === inputCount && origins.every((o, i) => o === i);
  const reading = outputs.size > 0 || collapse.size > 0;
  if (inputsSame && !reading) return [];
  const sites = declarationCalls(state.model, path, name);
  const piped = sites.find((s) => s.call === null);
  if (piped && !inputsSame)
    throw new EditRefusal(
      "invalid",
      `${name} is called with a pipe in ${piped.path}; ${changes.fix ?? "change its inputs in the Code tab"}. Nothing was changed.`,
      piped.path,
    );
  const out: { path: string; edit: TextEdit }[] = [];
  for (const [item, { path: callerPath, calls }] of sitesByItem(sites)) {
    const file = state.model.file(callerPath)?.source as ScriptSourceFile;
    const removed: AstNode[] = [];
    let updated: AstNode = item;
    if (reading) {
      const names = new Set(
        sites.filter((s) => s.path === callerPath).map((s) => s.localName),
      );
      const reads = outputReads(
        item,
        calls,
        names,
        new Set([...outputs.keys(), ...collapse]),
      );
      updated = rewriteReads(
        updated,
        reads,
        outputs,
        collapse,
        changes.legacyOnly,
      );
    }
    if (!inputsSame)
      for (const call of calls) {
        const args = remapArguments(call, origins, changes.unfed);
        // a call that passes what it passed (a new take left unfed) is left as it is
        if (
          args.length === call.args.length &&
          args.every((a, i) => a === call.args[i])
        )
          continue;
        const kept = new Set<unknown>(args);
        removed.push(...call.args.filter((a) => !kept.has(a)));
        updated = replaceNode(updated, call, { ...call, args } as MethodCall);
      }
    if (updated === item) continue;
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

/** What a change to a callee's inputs and outputs asks of its call sites. */
export interface CallSiteChanges {
  /** The positional argument each input now has came from: the original input's index, null for a new one. */
  readonly origins: readonly (number | null)[];
  readonly inputCount: number;
  /** Outputs renamed, old name to new. */
  readonly outputs: ReadonlyMap<string, string>;
  /** Outputs whose reads become the call's result: the callee has this one output left (F-316). */
  readonly collapse?: ReadonlySet<string>;
  /** Only the legacy `.out.name` reads follow the renames: the callee has a sole output, which typed code reads without its name. */
  readonly legacyOnly?: boolean;
  /** A new input gets no argument (a new workflow take, ADR 0068) rather than `null`. */
  readonly unfed?: boolean;
  /** What to tell the user to do about a piped call; the end of "...; <fix>." */
  readonly fix?: string;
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
export function introduced(node: AstNode): string[] {
  const n = node as unknown as {
    params?: readonly { name: { name: string } }[] | null;
    body?: unknown;
    statements?: readonly AstNode[];
    items?: readonly AstNode[];
    inputs?: Section<{ name?: { name: string } }> | null;
    takes?: Section<{ name?: { name: string } }> | null;
  };
  const named = (items: readonly { name?: { name: string } }[] = []) =>
    items.flatMap((i) => (i.name ? [i.name.name] : []));
  switch (node.kind) {
    case "Function":
      return (n.params ?? []).map((p) => p.name.name);
    case "Process":
      return named(n.inputs?.items);
    case "Workflow":
      return named(n.takes?.items);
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

/** The `Variable` reads of the names in `names` under `node`, except where a closure parameter or a local shadows the name. */
export function usesOf(node: AstNode, names: ReadonlySet<string>): AstNode[] {
  const found: AstNode[] = [];
  const visit = (n: AstNode, active: ReadonlySet<string>): void => {
    let scope = active;
    const hidden = introduced(n).filter((name) => active.has(name));
    if (hidden.length > 0) {
      const next = new Set(active);
      for (const name of hidden) next.delete(name);
      scope = next;
    }
    if (
      n.kind === "Variable" &&
      scope.has((n as unknown as { name: string }).name)
    )
      found.push(n);
    for (const child of childNodes(n)) visit(child, scope);
  };
  visit(node, names);
  return found;
}

/** `node` with each `Variable` named in `renames` renamed, except where a closure parameter or a local shadows it; the node itself when it reads none. */
export function renameUses<T extends AstNode>(
  node: T,
  renames: ReadonlyMap<string, string>,
): T {
  let result: AstNode = node;
  for (const v of usesOf(node, new Set(renames.keys()))) {
    const next = variable(
      renames.get((v as unknown as { name: string }).name) as string,
    );
    result = replaceNode(result, v, carry(next, v));
  }
  return result as T;
}

/** The callers that read one of the outputs `names` of the callee by name: where, and which output. */
export function outputReaders(
  state: EditState,
  path: string,
  name: string,
  names: ReadonlySet<string>,
): { path: string; name: string }[] {
  const sites = declarationCalls(state.model, path, name);
  const found: { path: string; name: string }[] = [];
  for (const [item, { path: callerPath, calls }] of sitesByItem(sites)) {
    const locals = new Set(
      sites.filter((s) => s.path === callerPath).map((s) => s.localName),
    );
    for (const read of outputReads(item, calls, locals, names))
      found.push({ path: callerPath, name: read.name });
  }
  return found;
}

/** The callers that read the callee's legacy `.out` as a whole, and whether by position (`W.out[1]`). */
export function legacyOutReaders(
  state: EditState,
  path: string,
  name: string,
): { path: string; positional: boolean }[] {
  const sites = declarationCalls(state.model, path, name);
  const found: { path: string; positional: boolean }[] = [];
  for (const [item, { path: callerPath, calls }] of sitesByItem(sites)) {
    const locals = new Set(
      sites.filter((s) => s.path === callerPath).map((s) => s.localName),
    );
    for (const access of legacyOutAccesses(item, calls, locals))
      found.push({ path: callerPath, positional: access.positional });
  }
  return found;
}
