// The statements a copy carries when it holds a factory, chain or code node (F-315, UX-26, ADR 0074): the statement's
// source text with the places in it that a paste may have to change (the variables it assigns, the names it reads, the
// callees it calls and the arguments fed from outside the copy), as offsets into that text. Plain data, like the rest
// of the fragment.
import {
  type AstNode,
  type CallNode,
  type GraphNode,
  type MethodCall,
  type Range,
  type Statement,
  walk,
} from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { EditRefusal } from "../edit/refusal";
import { locateWorkflow } from "../edit/workflow";
import type { Point } from "../layout";
import { statementVariables } from "../projection/free-variables";

export interface TextSpan {
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

/** How a read is resolved in the target: see `statementUnits`. */
export type ReadClass = "internal" | "callee" | "params" | "external";

export interface FragmentRead extends TextSpan {
  readonly class: ReadClass;
  /** The first property read (`params.reads` gives `reads`); null when none. */
  readonly property: string | null;
}

/** The name of a copied call in the statement, where it sits and what it stands for. */
export interface FragmentCallee extends TextSpan {
  /** The id of the call's node in the source project. */
  readonly node: string;
  /** The declared name of the process or workflow (`name` is the name the source calls it by). */
  readonly declared: string;
}

/**
 * A name the statement uses that the source file's scope binds (a function, or a process or workflow read as `P.out`)
 * and the copy doesn't carry as a node. The target has to bind it to the same definition (ADR 0074).
 */
export interface FragmentScoped extends TextSpan {
  /** Same for every use of one definition: `scoped:<file>#<declared name>`. */
  readonly key: string;
  readonly declared: string;
  /** The project path of the file that declares it. */
  readonly definition: string;
  /** The definition sits in the file of the workflow the statement was copied from. */
  readonly inline: boolean;
}

/** A replacement made to the text before anything else: an argument fed from outside the copy is removed or `null`. */
export interface ClearedArgument {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface FragmentStatementNode {
  readonly source: string;
  readonly label: string;
  readonly offset: Point;
}

export interface FragmentStatement {
  readonly kind: "statement";
  /** The nodes the statement made, in order. */
  readonly nodes: readonly FragmentStatementNode[];
  /** The names the statement binds. */
  readonly binds: readonly string[];
  /** The statement's source, without the comments attached to it. */
  readonly text: string;
  readonly writes: readonly TextSpan[];
  readonly reads: readonly FragmentRead[];
  readonly callees: readonly FragmentCallee[];
  readonly scoped: readonly FragmentScoped[];
  /** Names bound inside the text (closure parameters, local variables): a renamed variable must not take one. */
  readonly locals: readonly string[];
  readonly clearedArguments: readonly ClearedArgument[];
  /** `x = ` before a call, when the statement is only that: dropped if nothing in the copy reads `x`. */
  readonly assignment: { readonly start: number; readonly end: number } | null;
}

/** What a paste decided for one statement. */
export interface StatementNames {
  /** Assigned variable to its new name. */
  readonly writes: ReadonlyMap<string, string>;
  /** The name a copied callee was called by to the name it has in the target, by the source node's id. */
  readonly callees: ReadonlyMap<string, string>;
  /** The same by the name the source called it by, for reads such as `P.out.x`. */
  readonly calleeReads: ReadonlyMap<string, string>;
  /** The name each scoped definition has in the target, by `FragmentScoped.key`. */
  readonly scoped: ReadonlyMap<string, string>;
  readonly dropAssignment: boolean;
}

/** The declared name, kind and file of a copied call; throws the refusal when it can't be copied. */
export type DescribeCall = (node: CallNode) => { readonly declared: string };

const sameRange = (a: Range, b: Range) =>
  a.start === b.start && a.end === b.end;
const within = (outer: Range, inner: Range) =>
  outer.start <= inner.start && inner.end <= outer.end;

/** The AST statement a projected statement stands for: the outermost node with its range. */
function statementAt(root: AstNode, range: Range): Statement | null {
  let found: Statement | null = null;
  walk(root, (node) => {
    if (found !== null) return false;
    if (sameRange(node.range, range)) {
      found = node as Statement;
      return false;
    }
    return undefined;
  });
  return found;
}

/** The text edits that clear `cleared` arguments (their ranges are in the file) of one call. */
function clearEdits(
  call: MethodCall,
  cleared: readonly Range[],
  base: number,
): ClearedArgument[] {
  const args = call.args;
  const hit = (a: (typeof args)[number]) =>
    cleared.some((r) => within(a.range, r));
  const positional = args.filter((a) => a.kind !== "NamedArgument");
  // trailing positional arguments and named ones are removed; earlier ones become null so the rest keep their place
  const trailing = new Set<(typeof args)[number]>();
  for (let i = positional.length - 1; i >= 0; i--) {
    const a = positional[i] as (typeof args)[number];
    if (!hit(a)) break;
    trailing.add(a);
  }
  const removed = args.filter(
    (a) => hit(a) && (a.kind === "NamedArgument" || trailing.has(a)),
  );
  const nulled = args.filter((a) => hit(a) && !removed.includes(a));
  const spans: { start: number; end: number; text: string }[] = nulled.map(
    (a) => ({ start: a.range.start, end: a.range.end, text: "null" }),
  );
  for (const a of removed) {
    const at = args.indexOf(a);
    const previous = args[at - 1];
    const next = args[at + 1];
    if (previous)
      spans.push({ start: previous.range.end, end: a.range.end, text: "" });
    else if (next)
      spans.push({ start: a.range.start, end: next.range.start, text: "" });
    else spans.push({ start: a.range.start, end: a.range.end, text: "" });
  }
  spans.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number; text: string }[] = [];
  for (const s of spans) {
    const last = merged.at(-1);
    if (last && s.start <= last.end && s.text === "" && last.text === "")
      last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  return merged.map((s) => ({
    start: s.start - base,
    end: s.end - base,
    text: s.text,
  }));
}

/** The statements that hold the selected nodes, in source order, with what a paste has to know about each. */
export function statementUnits(
  state: EditState,
  workflow: { readonly path: string; readonly workflow: string | null },
  selected: ReadonlySet<string>,
  offsetOf: (id: string) => Point | null,
  describe: DescribeCall,
): readonly FragmentStatement[] {
  const { file, def, projection } = locateWorkflow(state, workflow);
  const chosen = projection.statements.filter((s) =>
    s.nodes.some((id) => selected.has(id)),
  );
  const copied = new Set(chosen.flatMap((s) => s.nodes));
  for (const id of selected)
    if (!copied.has(id))
      throw new EditRefusal(
        "invalid",
        "A selected node isn't made by a statement of the workflow, so it can't be copied.",
      );
  const byId = new Map(projection.nodes.map((n) => [n.id, n]));
  // names the source workflow binds: what a read has to find in the target when the copy doesn't carry it
  const known = new Set<string>([
    ...projection.nodes.flatMap((n) => (n.kind === "take" ? [n.name] : [])),
    ...projection.statements.flatMap((s) => s.binds),
  ]);
  const calleeNames = new Set<string>();
  for (const s of chosen)
    for (const id of s.nodes) {
      const n = byId.get(id);
      if (n?.kind === "call") calleeNames.add(n.callee.name);
    }
  const written = new Set<string>();
  const units: FragmentStatement[] = [];
  for (const projected of chosen) {
    const ast = statementAt(def, projected.range);
    if (!ast)
      throw new EditRefusal(
        "internal",
        "A statement of the workflow wasn't found, so it can't be copied.",
      );
    const base = projected.range.start;
    const text = file.text.slice(base, projected.range.end);
    const rel = (r: Range) => ({ start: r.start - base, end: r.end - base });
    const nodes = projected.nodes.map((id) => byId.get(id) as GraphNode);
    const callees: FragmentCallee[] = [];
    const cleared: Range[] = [];
    const clearedEdits: ClearedArgument[] = [];
    for (const node of nodes) {
      if (node.kind !== "call") continue;
      const { declared } = describe(node);
      let call: MethodCall | null = null;
      walk(ast, (n) => {
        if (call !== null) return false;
        const c = n as MethodCall;
        if (
          c.kind === "MethodCall" &&
          c.receiver === null &&
          c.method.kind === "Identifier" &&
          c.method.name === node.callee.name
        ) {
          call = c;
          return false;
        }
        return undefined;
      });
      const found = call as MethodCall | null;
      if (found) {
        callees.push({
          ...rel(found.method.range),
          name: node.callee.name,
          node: node.id,
          declared,
        });
        const mine: Range[] = [];
        for (const input of node.inputs) {
          if (input.argument === null) continue;
          const fed = projection.edges.filter(
            (e) => e.to.node === node.id && e.to.port === input.id,
          );
          const outside = fed.some(
            (e) =>
              !copied.has(e.from.node) &&
              byId.get(e.from.node)?.kind !== "params",
          );
          if (outside) mine.push(input.argument);
        }
        if (mine.length > 0) {
          cleared.push(...mine);
          clearedEdits.push(...clearEdits(found, mine, base));
        }
      }
    }
    const { reads, writes } = statementVariables(ast);
    const fragmentReads: FragmentRead[] = [];
    const scoped: FragmentScoped[] = [];
    const scopedAt = (name: string, range: Range): boolean => {
      const binding = state.model.lookup(workflow.path, name);
      if (!binding) return false;
      let declared = name;
      let definition = workflow.path;
      if (binding.kind === "include") {
        const { target } = binding.include;
        if (target.kind !== "file" || binding.entry.declaration === null)
          throw new EditRefusal(
            "invalid",
            `${name} can't be copied: it isn't defined in a file of this project.`,
          );
        declared = binding.entry.entry.name.name;
        definition = target.path;
      }
      scoped.push({
        ...rel(range),
        name,
        key: `scoped:${definition}#${declared}`,
        declared,
        definition,
        inline: definition === workflow.path,
      });
      return true;
    };
    for (const r of reads) {
      if (cleared.some((c) => within(c, r.range))) continue;
      let cls: ReadClass | null = null;
      if (calleeNames.has(r.name)) cls = "callee";
      else if (written.has(r.name)) cls = "internal";
      else if (r.name === "params") cls = "params";
      else if (known.has(r.name)) cls = "external";
      else {
        scopedAt(r.name, r.range);
        continue;
      }
      if (cls === null) continue;
      fragmentReads.push({
        ...rel(r.range),
        name: r.name,
        class: cls,
        property: r.properties[0] ?? null,
      });
    }
    // functions and other names called without a receiver
    const calleeStarts = new Set(callees.map((c) => c.start));
    walk(ast, (n) => {
      const c = n as MethodCall;
      if (
        c.kind === "MethodCall" &&
        c.receiver === null &&
        c.method.kind === "Identifier" &&
        !calleeStarts.has(c.method.range.start - base) &&
        !known.has(c.method.name) &&
        !cleared.some((r) => within(r, c.method.range))
      )
        scopedAt(c.method.name, c.method.range);
      return undefined;
    });
    const locals = new Set<string>();
    walk(ast, (n, parent) => {
      const a = n as AstNode & {
        params?: readonly { name: { name: string } }[] | null;
        targets?: readonly { name: { name: string } }[];
        variable?: { name: string };
      };
      if (a.kind === "Closure")
        for (const p of a.params ?? []) locals.add(p.name.name);
      if (a.kind === "VariableDeclaration" && parent !== null)
        for (const t of a.targets ?? []) locals.add(t.name.name);
      if (a.kind === "Catch" && a.variable) locals.add(a.variable.name);
      return undefined;
    });
    const fragmentWrites = writes.map((w) => ({
      ...rel(w.range),
      name: w.name,
    }));
    for (const w of writes) written.add(w.name);
    // `x = P(...)` or `def x = P(...)` of a copied call
    let assignment: FragmentStatement["assignment"] = null;
    const value =
      ast.kind === "Assignment" &&
      ast.operator === "=" &&
      ast.target.kind === "Variable"
        ? ast.value
        : ast.kind === "VariableDeclaration" &&
            ast.targets.length === 1 &&
            !ast.multiple
          ? ast.initializer
          : null;
    if (
      value?.kind === "MethodCall" &&
      value.receiver === null &&
      callees.some((c) => c.name === (value.method as { name?: string }).name)
    )
      assignment = { start: 0, end: value.range.start - base };
    const offsets = nodes.map((n) => offsetOf(n.id));
    const fallback = offsets.find((o) => o !== null) ?? {
      x: Number.NaN,
      y: Number.NaN,
    };
    units.push({
      kind: "statement",
      nodes: nodes.map((n, i) => ({
        source: n.id,
        label: n.label,
        offset: offsets[i] ?? fallback,
      })),
      binds: projected.binds,
      text,
      writes: fragmentWrites,
      reads: fragmentReads,
      callees,
      scoped,
      locals: [...locals],
      clearedArguments: clearedEdits,
      assignment,
    });
  }
  return units;
}

/** The statement's text as the target takes it: renames, aliases, cleared arguments and a dropped assignment applied. */
export function statementText(
  unit: FragmentStatement,
  names: StatementNames,
): string {
  const edits: { start: number; end: number; text: string }[] = [
    ...unit.clearedArguments,
  ];
  const drop = names.dropAssignment ? unit.assignment : null;
  if (drop) edits.push({ start: drop.start, end: drop.end, text: "" });
  const inDrop = (s: { start: number; end: number }) =>
    drop !== null && s.start >= drop.start && s.end <= drop.end;
  for (const w of unit.writes) {
    const to = names.writes.get(w.name);
    if (to !== undefined && to !== w.name && !inDrop(w))
      edits.push({ start: w.start, end: w.end, text: to });
  }
  for (const r of unit.reads) {
    const to =
      r.class === "internal"
        ? names.writes.get(r.name)
        : r.class === "callee"
          ? names.calleeReads.get(r.name)
          : undefined;
    if (to !== undefined && to !== r.name)
      edits.push({ start: r.start, end: r.end, text: to });
  }
  for (const c of unit.scoped) {
    const to = names.scoped.get(c.key);
    if (to !== undefined && to !== c.name)
      edits.push({ start: c.start, end: c.end, text: to });
  }
  for (const c of unit.callees) {
    const to = names.callees.get(c.node);
    if (to !== undefined && to !== c.name)
      edits.push({ start: c.start, end: c.end, text: to });
  }
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = unit.text;
  for (const e of edits)
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
