// Hover help for the Code tab and the Code view (F-317, UX-43, ADR 0073): the catalogue entry of the directive, operator,
// function, type, constant or feature flag under the cursor. The page can't load the pack (ADR 0043), so the worker resolves
// the offset against the parsed text and sends back plain data; the page formats it.
import {
  type CatalogueEntry,
  childNodes,
  type Expression,
  type FeatureFlagEntry,
  type MethodCall,
  type Range,
  type ScriptCatalogue,
  type ScriptNode,
  type ScriptSourceFile,
  type Signature,
  walk,
} from "@nf-builder/lang-core";

export type HoverKind =
  | "directive"
  | "qualifier"
  | "factory"
  | "operator"
  | "function"
  | "constant"
  | "namespace"
  | "member"
  | "type"
  | "featureFlag";

export interface HoverEntry {
  readonly title: string;
  readonly kind: HoverKind;
  readonly signatures: readonly string[];
  readonly description: string;
  readonly deprecated: boolean;
}

/** `start` and `end` are offsets in the text that was asked about. */
export interface HoverResult {
  readonly start: number;
  readonly end: number;
  readonly entries: readonly HoverEntry[];
}

const MAX_ENTRIES = 3;
const MAX_DEPTH = 6;

const short = (type: string): string => type.replace(/\bshim\./g, "");
const base = (type: string): string => {
  const name = short(type);
  const i = name.indexOf("<");
  return i < 0 ? name : name.slice(0, i);
};

/** `cpus(value: Integer)`, `map(closure: Closure) -> Channel<R>`; a void result isn't printed. */
export function formatSignature(name: string, signature: Signature): string {
  const last = signature.parameters.length - 1;
  const params = signature.parameters
    .map(
      (p, i) =>
        `${signature.varargs && i === last ? "..." : ""}${p.name}: ${short(p.type)}`,
    )
    .join(", ");
  const returns = short(signature.returns);
  return `${name}(${params})${returns === "void" ? "" : ` -> ${returns}`}`;
}

function entryOf(
  kind: HoverKind,
  title: string,
  name: string,
  e: CatalogueEntry,
): HoverEntry {
  return {
    title,
    kind,
    signatures: e.signatures.map((s) => formatSignature(name, s)),
    description: e.description,
    deprecated: e.deprecated,
  };
}

const flagEntry = (f: FeatureFlagEntry): HoverEntry => ({
  title: f.name,
  kind: "featureFlag",
  signatures: [],
  description: f.description,
  deprecated: false,
});

const find = (list: readonly CatalogueEntry[], name: string) =>
  list.filter((e) => e.name === name);

const typeGroups = (c: ScriptCatalogue, name: string) =>
  c.types.filter((t) => base(t.name) === name);

/** The types whose members the catalogue gives under `Iterable`. */
const ITERABLE_TYPES = new Set(["Bag", "List", "Set"]);

const ownMembers = (c: ScriptCatalogue, type: string, name: string) =>
  typeGroups(c, type).flatMap((g) =>
    find(g.members, name).map((entry) => ({
      entry,
      title: `${base(g.name)}.${name}`,
    })),
  );

/** The members called `name` of `type`: its own group's, and for a Bag, List or Set without one, Iterable's. */
function memberDefs(c: ScriptCatalogue, type: string, name: string) {
  const own = ownMembers(c, type, name);
  return own.length === 0 && ITERABLE_TYPES.has(type)
    ? ownMembers(c, "Iterable", name)
    : own;
}

/** What a member of `type` is called, as hover entries: `String.contains`. */
const typeMembers = (c: ScriptCatalogue, type: string, name: string) =>
  memberDefs(c, type, name).map((m) =>
    entryOf("member", m.title, name, m.entry),
  );

/** The first entry of each kind and title: `Duration` and `shim.Duration` are one. */
function unique(entries: readonly HoverEntry[]): HoverEntry[] {
  const seen = new Set<string>();
  return entries.filter((e) => {
    const key = `${e.kind}:${e.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every entry that could be meant by `.name` on a receiver of unknown type: operators and the members of every other type. */
function unknownReceiverEntries(
  c: ScriptCatalogue,
  name: string,
): HoverEntry[] {
  const others = c.types
    .filter((t) => base(t.name) !== "Channel" && base(t.name) !== "Value")
    .flatMap((t) => typeMembers(c, base(t.name), name));
  return unique([...operatorEntries(c, name), ...others]);
}

function operatorEntries(
  c: ScriptCatalogue,
  name: string,
  receiver?: "Channel" | "Value",
): HoverEntry[] {
  return c.operators
    .filter((o) => o.name === name && (!receiver || o.receiver === receiver))
    .map((o) => entryOf("operator", `${o.receiver}.${name}`, name, o));
}

/** The innermost node at `offset` and its ancestors, root first. */
function pathAt(root: ScriptNode, offset: number): ScriptNode[] {
  const path: ScriptNode[] = [root];
  for (;;) {
    const current = path[path.length - 1] as ScriptNode;
    const next = childNodes(current).find(
      (c) => c.range.start <= offset && offset < c.range.end,
    );
    if (!next) return path;
    path.push(next as ScriptNode);
  }
}

type Bindings = Map<string, Expression | string>;

/** Where each local name is given a value or a type: the first `def x = …`, `x = …` or `x: T` for it. */
function bindingsOf(root: ScriptNode): Bindings {
  const out: Bindings = new Map();
  walk(root, (node) => {
    const n = node as ScriptNode;
    if (n.kind === "VariableDeclaration" && !n.multiple && n.initializer) {
      const name = n.targets[0]?.name.name;
      if (name !== undefined && !out.has(name)) out.set(name, n.initializer);
    } else if (
      n.kind === "Assignment" &&
      n.operator === "=" &&
      n.target.kind === "Variable" &&
      !out.has(n.target.name)
    ) {
      out.set(n.target.name, n.value);
    } else if (n.kind === "TypedName" && n.type && !out.has(n.name.name)) {
      out.set(n.name.name, base(n.type.name));
    }
    return undefined;
  });
  return out;
}

const isChannelName = (e: Expression | null): boolean =>
  e?.kind === "Variable" && (e.name === "channel" || e.name === "Channel");

/** The base name of the type `e` has, as far as the text shows it; undefined when unknown. */
function inferType(
  e: Expression,
  c: ScriptCatalogue,
  bindings: Bindings,
  depth = 0,
): string | undefined {
  if (depth > MAX_DEPTH) return undefined;
  switch (e.kind) {
    case "Parenthesized":
      return inferType(e.expression, c, bindings, depth + 1);
    case "String":
    case "GString":
      return "String";
    case "List":
      return "List";
    case "Map":
      return "Map";
    case "Number":
      return e.integer ? "Integer" : "Float";
    case "Variable": {
      const bound = bindings.get(e.name);
      if (typeof bound === "string") return bound;
      return bound ? inferType(bound, c, bindings, depth + 1) : undefined;
    }
    case "MethodCall": {
      if (e.method.kind !== "Identifier") return undefined;
      const name = e.method.name;
      if (isChannelName(e.receiver)) {
        const f = find(c.factories, name)[0];
        return f?.signatures[0] ? base(f.signatures[0].returns) : "Channel";
      }
      if (!e.receiver) return undefined;
      const owner = inferType(e.receiver, c, bindings, depth + 1);
      if (owner === "Channel" || owner === "Value") {
        const o = c.operators.find(
          (x) => x.name === name && x.receiver === owner,
        );
        return o?.signatures[0] ? base(o.signatures[0].returns) : undefined;
      }
      if (!owner) {
        // an unknown receiver: the result is known when every entry that could be meant gives the same type
        const results = new Set(
          [
            ...c.operators.filter((o) => o.name === name),
            ...c.types.flatMap((t) => find(t.members, name)),
          ].flatMap((x) => x.signatures.map((s) => base(s.returns))),
        );
        const [only] = results;
        return results.size === 1 ? only : undefined;
      }
      const returns = memberDefs(c, owner, name)[0]?.entry.signatures[0]
        ?.returns;
      return returns === undefined ? undefined : base(returns);
    }
    default:
      return undefined;
  }
}

/** The entries for `name` on `receiver`: a factory, a namespace member, an operator or a member of the receiver's type. */
function memberEntries(
  receiver: Expression,
  name: string,
  c: ScriptCatalogue,
  bindings: Bindings,
  call: boolean,
): HoverEntry[] {
  if (receiver.kind === "Variable") {
    if (isChannelName(receiver))
      return find(c.factories, name).map((f) =>
        entryOf("factory", `channel.${name}`, name, f),
      );
    const ns = c.namespaces.find((n) => n.name === receiver.name);
    if (ns && !bindings.has(receiver.name))
      return find(ns.members, name).map((m) =>
        entryOf("member", `${ns.name}.${name}`, name, m),
      );
  }
  const type = inferType(receiver, c, bindings);
  if (type === "Channel" || type === "Value")
    return call ? operatorEntries(c, name, type) : [];
  if (type) {
    const known = typeMembers(c, type, name);
    if (known.length > 0) return unique(known).slice(0, MAX_ENTRIES);
  }
  // an unknown receiver, or a type the catalogue has no such member for: every entry that could be meant
  return call ? unknownReceiverEntries(c, name).slice(0, MAX_ENTRIES) : [];
}

type SectionOwner = {
  section: "directives" | "inputs" | "outputs" | "stage" | "topics";
  legacy: boolean;
  agent: boolean;
};

/** Which process or agent section a call sits in, when it is a statement of one (not under a closure or a named output). */
function sectionOf(
  path: readonly ScriptNode[],
  from: number,
): SectionOwner | null {
  for (let i = from; i >= 0; i--) {
    const n = path[i];
    if (!n) return null;
    if (n.kind === "Closure" || n.kind === "NamedOutput") return null;
    if (n.kind !== "Section") continue;
    const owner = path[i - 1];
    if (owner?.kind !== "Process" && owner?.kind !== "Agent") return null;
    const key = (
      ["directives", "inputs", "outputs", "stage", "topics"] as const
    ).find((k) => (owner as unknown as Record<string, unknown>)[k] === n);
    if (!key) return null;
    return {
      section: key,
      legacy: owner.kind === "Process" && !owner.typed,
      agent: owner.kind === "Agent",
    };
  }
  return null;
}

function callEntries(
  call: MethodCall,
  path: readonly ScriptNode[],
  index: number,
  c: ScriptCatalogue,
  bindings: Bindings,
): HoverEntry[] {
  if (call.method.kind !== "Identifier") return [];
  const name = call.method.name;
  if (call.receiver)
    return memberEntries(call.receiver, name, c, bindings, true);
  const owner = sectionOf(path, index - 1);
  if (owner) {
    const parent = path[index - 1];
    const direct = parent?.kind === "ExpressionStatement";
    if (owner.section === "directives") {
      // a directive is the statement's own call; a call inside its arguments is a function
      if (direct) {
        const list = owner.agent ? c.agentDirectives : c.directives;
        const found = find(list, name);
        if (found.length > 0)
          return found.map((e) => entryOf("directive", name, name, e));
      }
      return find(c.functions, name).map((f) =>
        entryOf("function", name, name, f),
      );
    }
    const lists = c.processSections;
    const list =
      owner.section === "inputs"
        ? lists.inputs
        : owner.section === "stage"
          ? lists.stage
          : owner.legacy
            ? lists.outputs
            : lists.typedOutputs; // typed outputs and topics
    const found = find(list, name);
    if (found.length > 0)
      return found.map((e) => entryOf("qualifier", name, name, e));
  }
  return find(c.functions, name).map((f) => entryOf("function", name, name, f));
}

function typeEntries(name: string, c: ScriptCatalogue): HoverEntry[] {
  const t = base(name.slice(name.lastIndexOf(".") + 1));
  return typeGroups(c, t).map((g) => ({
    title: base(g.name),
    kind: "type" as const,
    signatures: [],
    description: g.description,
    deprecated: false,
  }));
}

/** The catalogue help for the word at `offset` in a parsed script, or null for anything else (a keyword, a string, a local name). */
export function hoverAt(
  file: ScriptSourceFile,
  catalogue: ScriptCatalogue,
  offset: number,
): HoverResult | null {
  const ast = file.ast;
  if (!ast) return null;
  const path = pathAt(ast, offset);
  const index = path.length - 1;
  const node = path[index];
  if (!node) return null;
  const parent = path[index - 1];
  const bindings = bindingsOf(ast);
  const result = (range: Range, entries: HoverEntry[], length?: number) =>
    entries.length === 0
      ? null
      : {
          start: range.start,
          end: length === undefined ? range.end : range.start + length,
          entries: unique(entries),
        };
  switch (node.kind) {
    case "Identifier": {
      if (parent?.kind === "FeatureFlag" && parent.name === node) {
        const flag = catalogue.featureFlags.find((f) => f.name === node.name);
        return flag ? result(node.range, [flagEntry(flag)]) : null;
      }
      if (parent?.kind === "MethodCall" && parent.method === node)
        return result(
          node.range,
          callEntries(parent, path, index - 1, catalogue, bindings),
        );
      if (parent?.kind === "Property" && parent.property === node)
        return result(
          node.range,
          memberEntries(parent.object, node.name, catalogue, bindings, false),
        );
      return null;
    }
    case "Variable": {
      if (bindings.has(node.name)) return null;
      const constant = find(catalogue.constants, node.name);
      if (constant.length > 0)
        return result(
          node.range,
          constant.map((e) => entryOf("constant", node.name, node.name, e)),
        );
      const ns = catalogue.namespaces.find((n) => n.name === node.name);
      if (ns)
        return result(node.range, [
          {
            title: ns.name,
            kind: "namespace",
            signatures: [],
            description: ns.description,
            deprecated: false,
          },
        ]);
      return result(node.range, typeEntries(node.name, catalogue));
    }
    case "TypeRef":
      return result(
        node.range,
        typeEntries(node.name, catalogue),
        node.name.length,
      );
    default:
      return null;
  }
}

const isChannelWord = (w: string | undefined) =>
  w === "channel" || w === "Channel";

/**
 * The same help for text that doesn't parse: the word at `offset` (and the word before a `.`), answered only when the
 * catalogue has exactly one entry for it.
 */
export function lexicalHover(
  text: string,
  catalogue: ScriptCatalogue,
  offset: number,
): HoverResult | null {
  const isWord = (ch: string | undefined) => ch !== undefined && /\w/.test(ch);
  if (!isWord(text[offset])) return null;
  let start = offset;
  while (isWord(text[start - 1])) start--;
  let end = offset;
  while (isWord(text[end])) end++;
  const word = text.slice(start, end);
  if (/^\d/.test(word)) return null;
  // a feature flag is a dotted name
  const dotted = (ch: string | undefined) => isWord(ch) || ch === ".";
  let flagStart = start;
  while (dotted(text[flagStart - 1])) flagStart--;
  let flagEnd = end;
  while (dotted(text[flagEnd])) flagEnd++;
  const flag = catalogue.featureFlags.find(
    (f) => f.name === text.slice(flagStart, flagEnd),
  );
  if (flag)
    return { start: flagStart, end: flagEnd, entries: [flagEntry(flag)] };
  let receiver: string | undefined;
  if (text[start - 1] === ".") {
    let r = start - 1;
    while (isWord(text[r - 1])) r--;
    receiver = text.slice(r, start - 1);
  }
  const c = catalogue;
  let entries: HoverEntry[];
  if (isChannelWord(receiver))
    entries = find(c.factories, word).map((f) =>
      entryOf("factory", `channel.${word}`, word, f),
    );
  else if (receiver !== undefined) {
    const ns = c.namespaces.find((n) => n.name === receiver);
    entries = ns
      ? find(ns.members, word).map((m) =>
          entryOf("member", `${ns.name}.${word}`, word, m),
        )
      : unknownReceiverEntries(c, word);
  } else {
    const sections = c.processSections;
    entries = [
      ...find(c.directives, word).map((e) =>
        entryOf("directive", word, word, e),
      ),
      ...find(c.agentDirectives, word).map((e) =>
        entryOf("directive", word, word, e),
      ),
      ...[
        ...sections.inputs,
        ...sections.outputs,
        ...sections.typedOutputs,
        ...sections.stage,
      ]
        .filter((e) => e.name === word)
        .map((e) => entryOf("qualifier", word, word, e)),
      ...find(c.functions, word).map((e) => entryOf("function", word, word, e)),
      ...find(c.constants, word).map((e) => entryOf("constant", word, word, e)),
      ...typeEntries(word, c),
    ];
  }
  const found = unique(entries);
  return found.length === 1 ? { start, end, entries: found } : null;
}
