// Where a process or workflow is called, what its calls pass after its inputs change, and what reads its outputs
// (F-303, F-316, ADR 0039, LA-33).
import {
  type Argument,
  type AstNode,
  type IncludableDeclaration,
  type MethodCall,
  type PropertyExpr,
  walk,
} from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import { identifier, nullLiteral, replaceNode } from "./nodes";

export interface CallSite {
  readonly path: string;
  /** The name the file calls it by: the include's alias, else the name. */
  readonly localName: string;
  /** The call; null for a use that has no argument list to change, such as `channel.of(1) | NAME`. */
  readonly call: MethodCall | null;
  /** The top-level item (workflow or function) holding it. */
  readonly item: AstNode;
}

/** Every call of the process or workflow `name` declared in `path`: in its own file and in every file that includes it, aliased or not. */
export function declarationCalls(
  model: ProjectModel,
  path: string,
  name: string,
): CallSite[] {
  const target = model.file(path)?.declarations.get(name)?.declaration;
  if (!target) return [];
  const sites: CallSite[] = [];
  for (const p of model.paths()) {
    const file = model.file(p);
    if (file?.source.language !== "nextflow" || !file.source.ast) continue;
    const locals = new Set<string>();
    for (const [local, binding] of file.scope) {
      const bound: IncludableDeclaration | null | undefined =
        binding.kind === "declaration"
          ? binding.declaration
          : binding.entry.declaration;
      if (bound === target) locals.add(local);
    }
    if (locals.size === 0) continue;
    for (const item of file.source.ast.body) {
      if (item.kind === "Unparsed") continue;
      walk(item as AstNode, (node) => {
        const n = node as unknown as Record<string, unknown>;
        if (
          node.kind === "MethodCall" &&
          n.receiver === null &&
          (n.method as { kind: string; name?: string }).kind === "Identifier" &&
          locals.has((n.method as { name: string }).name)
        )
          sites.push({
            path: p,
            localName: (n.method as { name: string }).name,
            call: node as MethodCall,
            item: item as AstNode,
          });
        else if (node.kind === "Binary" && n.operator === "|") {
          const right = n.right as { kind: string; name?: string };
          if (right.kind === "Variable" && locals.has(right.name as string))
            sites.push({
              path: p,
              localName: right.name as string,
              call: null,
              item: item as AstNode,
            });
        }
        return undefined;
      });
    }
  }
  return sites;
}

/**
 * The call's arguments after its inputs were reordered, dropped or added: the positional argument each new input came
 * from (`origins`, null for a new input), then the named arguments as they were. A new input gets `null` (ADR 0066),
 * or with `unfed` no argument when nothing after it is passed (a new take, ADR 0068; a take the call didn't pass stays
 * unpassed, and `null` stands in for it when a later take is passed).
 */
export function remapArguments(
  call: MethodCall,
  origins: readonly (number | null)[],
  unfed = false,
): Argument[] {
  const positional = call.args.filter((a) => a.kind !== "NamedArgument");
  const named = call.args.filter((a) => a.kind === "NamedArgument");
  const picked = origins.map((origin) =>
    origin === null ? undefined : positional[origin],
  );
  if (unfed) {
    // trailing holes stay unpassed; an interior one is `null`, so later arguments keep the take they were for
    while (picked.length > 0 && picked[picked.length - 1] === undefined)
      picked.pop();
  }
  const mapped = picked.map((arg): Argument => arg ?? nullLiteral());
  return [...mapped, ...named];
}

/** One read of an output of a call: `r.out`, `CALL(...).out`, and the legacy `NAME.out.out` and `CALL(...).out.out` (`legacy`). */
export interface OutputRead {
  /** The whole property expression. */
  readonly node: PropertyExpr;
  /** The identifier naming the output. */
  readonly property: AstNode;
  readonly name: string;
  /** What is read from: the call, the variable holding its result, or (legacy) `NAME.out`'s object. */
  readonly object: AstNode;
  /** A `.out.name` read, valid in typed code only through the legacy callee. */
  readonly legacy: boolean;
}

/**
 * The reads of the outputs `names` of the calls `calls` in `item`: `r.name` where `r = CALL(...)`, `CALL(...).name`, and
 * the legacy `NAME.out.name` and `CALL(...).out.name` (`locals` are the names the file calls the callee by).
 */
export function outputReads(
  item: AstNode,
  calls: readonly MethodCall[],
  locals: ReadonlySet<string>,
  names: ReadonlySet<string>,
): OutputRead[] {
  const called = new Set<AstNode>(calls);
  // variables the item assigns a call's result to
  const holders = new Set<string>();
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
  const reads: OutputRead[] = [];
  walk(item, (n) => {
    if (n.kind !== "Property") return undefined;
    const { object, property } = n as unknown as {
      object: AstNode & { name?: string };
      property: { kind: string; name?: string };
    };
    if (property.kind !== "Identifier" || !names.has(property.name as string))
      return undefined;
    const read = (legacy: boolean, from: AstNode): OutputRead => ({
      node: n as PropertyExpr,
      property: property as unknown as AstNode,
      name: property.name as string,
      object: from,
      legacy,
    });
    // `X.out.old`: the legacy read through the callee's name
    const through =
      object.kind === "Property" &&
      (object as unknown as { property: { name?: string } }).property.name ===
        "out"
        ? (object as unknown as { object: AstNode & { name?: string } }).object
        : null;
    if (
      called.has(object) ||
      (object.kind === "Variable" && holders.has(object.name as string))
    )
      reads.push(read(false, object));
    else if (
      through !== null &&
      (called.has(through) ||
        (through.kind === "Variable" && locals.has(through.name as string)))
    )
      reads.push(read(true, through));
    return undefined;
  });
  return reads;
}

/**
 * `current` (a copy of `item` whose nodes are shared with it) with the reads of renamed outputs changed, and the reads
 * of `collapse` outputs, which a callee left with one output has read directly, turned into the call's result. A legacy
 * `NAME.out.name` stays as it is when collapsed: it is valid as it is (F-316). With `legacyOnly` only the `.out.name`
 * reads are renamed: a callee with one output is read without its name in typed code.
 */
export function rewriteReads(
  current: AstNode,
  reads: readonly OutputRead[],
  rename: ReadonlyMap<string, string>,
  collapse: ReadonlySet<string> = new Set(),
  legacyOnly = false,
): AstNode {
  let result = current;
  for (const read of reads) {
    const to = rename.get(read.name);
    if (collapse.has(read.name) && !read.legacy)
      result = replaceNode(result, read.node, read.object);
    else if (to !== undefined && (!legacyOnly || read.legacy))
      result = replaceNode(result, read.property, identifier(to));
  }
  return result;
}

/** Whether `call`'s result is used in `item`: any call that isn't a statement of its own (a bare `NAME(...)`) is. */
export function resultUsed(item: AstNode, call: MethodCall): boolean {
  let bare = false;
  walk(item, (n) => {
    if (
      n.kind === "ExpressionStatement" &&
      (n as unknown as { expression: AstNode }).expression === call
    )
      bare = true;
    return undefined;
  });
  return !bare;
}

/** The call sites grouped by the top-level item holding them: the item's file and its calls (a pipe-fed use has none). */
export function sitesByItem(
  sites: readonly CallSite[],
): Map<AstNode, { path: string; calls: MethodCall[] }> {
  const items = new Map<AstNode, { path: string; calls: MethodCall[] }>();
  for (const site of sites) {
    const entry = items.get(site.item) ?? { path: site.path, calls: [] };
    if (site.call !== null) entry.calls.push(site.call);
    items.set(site.item, entry);
  }
  return items;
}

/**
 * The legacy `.out` accesses of the callee in `item` (`NAME.out`, `CALL(...).out`), whatever follows: `positional` when
 * an index does (`NAME.out[1]`). `locals` are the names the file calls the callee by.
 */
export function legacyOutAccesses(
  item: AstNode,
  calls: readonly MethodCall[],
  locals: ReadonlySet<string>,
): { positional: boolean }[] {
  const called = new Set<AstNode>(calls);
  const outs = new Set<AstNode>();
  walk(item, (n) => {
    if (n.kind !== "Property") return undefined;
    const { object, property } = n as unknown as {
      object: AstNode & { name?: string };
      property: { name?: string };
    };
    if (
      property.name === "out" &&
      (called.has(object) ||
        (object.kind === "Variable" && locals.has(object.name as string)))
    )
      outs.add(n);
    return undefined;
  });
  const positional = new Set<AstNode>();
  walk(item, (n) => {
    if (
      n.kind === "Index" &&
      outs.has((n as unknown as { object: AstNode }).object)
    )
      positional.add((n as unknown as { object: AstNode }).object);
    return undefined;
  });
  return [...outs].map((o) => ({ positional: positional.has(o) }));
}
