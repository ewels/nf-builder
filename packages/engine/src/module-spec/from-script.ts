// What `nextflow module spec` derives from a module's script (FI-21): a port of its process (legacy and typed) and
// workflow visitors onto our AST. Only `input`, `output` and `topics` come from the code; the types are the ones the
// visitors give (a syntactic type for a legacy qualifier, the declared type or an inferred one for typed code) and null
// where module spec writes "TODO: Add type". Behaviour was checked against the pinned 26.10.7 on the fixtures under
// test/module-spec/fixtures and the f604-* oracle cases.
import type {
  Expression,
  ExpressionStatement,
  MethodCall,
  NamedArgument,
  NamedOutput,
  ProcessInput,
  ScriptCatalogue,
  ScriptSourceFile,
  TypedName,
  TypeRef,
  Wildcard,
} from "@nf-builder/lang-core";

/** An entry before merging: `type` null is a placeholder; `components` set is a tuple (or a record's fields). */
export interface GenParam {
  readonly name: string | null;
  readonly type: string | null;
  readonly components: readonly GenParam[] | null;
}

export interface GeneratedSpec {
  readonly kind: "Process" | "Workflow";
  /** The process or workflow name as written. */
  readonly name: string;
  readonly inputs: readonly GenParam[];
  readonly outputs: readonly GenParam[];
  readonly topics: readonly GenParam[];
}

const SINGLE = "Module script should define a single process or workflow";
type Env = ReadonlyMap<string, string | null>;
const param = (name: string | null, type: string | null): GenParam => ({
  name,
  type,
  components: null,
});
const group = (components: readonly GenParam[]): GenParam => ({
  name: null,
  type: null,
  components,
});

const SCALARS: Readonly<Record<string, string>> = {
  Path: "file",
  Boolean: "boolean",
  Float: "float",
  Integer: "integer",
  String: "string",
  Map: "map",
  Channel: "channel",
  Value: "value",
  Record: "record",
};
const COLLECTIONS = new Set(["List", "Set", "Bag", "Collection"]);

/** The v1 type of a declared type: a collection of Path is a file, any other collection a list. */
function typeOf(
  base: string,
  firstArg: string | null,
  records: ReadonlySet<string>,
): string | null {
  const scalar = SCALARS[base];
  if (scalar !== undefined) return scalar;
  if (COLLECTIONS.has(base)) return firstArg === "Path" ? "file" : "list";
  return records.has(base) ? "record" : null;
}

function declared(
  ref: TypeRef | null,
  records: ReadonlySet<string>,
): string | null {
  if (ref === null) return null;
  const first: TypeRef | Wildcard | undefined = ref.typeArguments[0];
  return typeOf(
    ref.name,
    first?.kind === "TypeRef" ? first.name : null,
    records,
  );
}

/** A function's return type in the catalogue (`file` gives Path, `files` Collection<Path>, `env` String). */
function returned(
  name: string,
  catalogue: ScriptCatalogue,
  records: ReadonlySet<string>,
): string | null {
  const entry =
    catalogue.processSections.typedOutputs.find((e) => e.name === name) ??
    catalogue.functions.find((e) => e.name === name);
  const text = entry?.signatures[0]?.returns;
  if (text === undefined) return null;
  const m = /^(\w+)(?:<(\w+)[^>]*>)?$/.exec(text);
  return m ? typeOf(m[1] as string, m[2] ?? null, records) : null;
}

interface Ctx {
  readonly catalogue: ScriptCatalogue;
  readonly records: ReadonlySet<string>;
}

interface Call {
  readonly name: string;
  readonly positional: readonly Expression[];
  readonly named: readonly NamedArgument[];
}

/** `name(args)`, `name args` (a command call) or a bare `name`: no receiver, no closure. */
function callOf(e: Expression): Call | null {
  if (e.kind === "Variable") return { name: e.name, positional: [], named: [] };
  if (
    e.kind !== "MethodCall" ||
    e.receiver !== null ||
    e.method.kind !== "Identifier" ||
    e.closures.length > 0
  )
    return null;
  const call: MethodCall = e;
  const method = e.method;
  return {
    name: method.name,
    positional: call.args.filter(
      (a): a is Expression => a.kind !== "NamedArgument",
    ),
    named: call.args.filter(
      (a): a is NamedArgument => a.kind === "NamedArgument",
    ),
  };
}

const keyOf = (n: NamedArgument): string =>
  n.name.kind === "Identifier" ? n.name.name : n.name.value;

const unwrap = (e: Expression): Expression =>
  e.kind === "Parenthesized" ? unwrap(e.expression) : e;

/** The type of a typed expression, as far as module spec's inference goes: literals, bound names, file/env/eval calls. */
function infer(e: Expression, env: Env, ctx: Ctx): string | null {
  switch (e.kind) {
    case "String":
    case "GString":
      return "string";
    case "Boolean":
      return "boolean";
    case "List":
      return "list";
    case "Map":
      return "map";
    case "Variable":
      return env.get(e.name) ?? null;
    case "MethodCall": {
      const call = callOf(e);
      if (call === null) return null;
      if (call.name === "record") return "record";
      if (call.name === "tuple") return null;
      return returned(call.name, ctx.catalogue, ctx.records);
    }
    default:
      return null;
  }
}

const single = (e: Expression, env: Env, ctx: Ctx): GenParam => {
  const inner = unwrap(e);
  return param(
    inner.kind === "Variable" ? inner.name : null,
    infer(inner, env, ctx),
  );
};

/** An unnamed typed output or topic: `tuple(...)` and `record(...)` list their components, anything else is one entry. */
function entry(e: Expression, env: Env, ctx: Ctx): GenParam {
  const call = callOf(e);
  if (call?.name === "tuple" && e.kind === "MethodCall")
    return group(call.positional.map((a) => single(a, env, ctx)));
  if (call?.name === "record" && e.kind === "MethodCall")
    return group(
      call.named.map((a) => param(keyOf(a), infer(a.value, env, ctx))),
    );
  return single(e, env, ctx);
}

function typedOutput(
  item: NamedOutput | ExpressionStatement,
  env: Env,
  ctx: Ctx,
): GenParam {
  if (item.kind === "NamedOutput")
    return param(
      item.name.name,
      item.type
        ? declared(item.type, ctx.records)
        : item.value
          ? infer(item.value, env, ctx)
          : (env.get(item.name.name) ?? null),
    );
  return entry(item.expression, env, ctx);
}

function typedInput(item: ProcessInput, ctx: Ctx): GenParam {
  const one = (t: TypedName): GenParam =>
    param(t.name.name, declared(t.type, ctx.records));
  if (item.kind === "TypedName") return one(item);
  return group(
    (item.kind === "TupleInput" ? item.components : item.fields).map(one),
  );
}

function bind(inputs: readonly GenParam[]): Env {
  const env = new Map<string, string | null>();
  const visit = (p: GenParam): void => {
    if (p.name !== null) env.set(p.name, p.type);
    p.components?.forEach(visit);
  };
  inputs.forEach(visit);
  return env;
}

/** The type of the literal a `val` qualifier holds, when it is one. */
function literal(e: Expression | undefined, env: Env, ctx: Ctx): string | null {
  if (e === undefined || e.kind === "Variable") return null;
  return infer(e, env, ctx);
}

/** One legacy qualifier: null when it isn't one we know. The name is the argument when that is a variable. */
function legacyParam(call: Call, env: Env, ctx: Ctx): GenParam | null {
  const first = call.positional[0];
  const arg = first && unwrap(first);
  const variable = arg?.kind === "Variable" ? arg.name : null;
  switch (call.name) {
    case "tuple": {
      const components: GenParam[] = [];
      for (const a of call.positional) {
        const inner = callOf(a);
        const p = inner && legacyParam(inner, env, ctx);
        if (!p) return null;
        components.push(p);
      }
      return group(components);
    }
    case "path":
    case "file":
      return param(variable, "file");
    case "env":
    case "eval":
    case "stdin":
    case "stdout":
      return param(null, "string");
    case "each":
      return param(variable, null);
    case "val":
      return variable !== null
        ? param(variable, variable === "meta" ? "map" : null)
        : param(null, literal(arg, env, ctx));
    default:
      return null;
  }
}

const slice = (
  file: ScriptSourceFile,
  node: { range: { start: number; end: number } },
) => file.text.slice(node.range.start, node.range.end);

function emitName(call: Call): string | null {
  const value = call.named.find((n) => keyOf(n) === "emit")?.value;
  if (value?.kind === "Variable") return value.name;
  if (value?.kind === "String") return value.value;
  return null;
}

export function specFromScript(
  file: ScriptSourceFile,
  catalogue: ScriptCatalogue,
): GeneratedSpec | { readonly reason: string } {
  const ast = file.ast;
  if (ast === null || file.problems.length > 0)
    return { reason: `${file.path} has syntax errors.` };
  const records = new Set(
    ast.body.flatMap((i) => (i.kind === "Record" ? [i.name.name] : [])),
  );
  const ctx: Ctx = { catalogue, records };
  const defs = ast.body.flatMap((i) =>
    i.kind === "Process" || (i.kind === "Workflow" && i.name !== null)
      ? [i]
      : [],
  );
  const def = defs[0];
  if (defs.length !== 1 || def === undefined) return { reason: SINGLE };

  if (def.kind === "Workflow") {
    const inputs = (def.takes?.items ?? []).map((t) =>
      param(t.name.name, declared(t.type, records)),
    );
    const env = bind(inputs);
    const outputs = (def.emits?.items ?? []).map((item): GenParam => {
      if (item.kind === "NamedOutput")
        return param(
          item.name.name,
          item.type
            ? declared(item.type, records)
            : item.value === null
              ? (env.get(item.name.name) ?? null)
              : item.value.kind === "Variable"
                ? (env.get(item.value.name) ?? null)
                : null,
        );
      return single(item.expression, env, ctx);
    });
    return {
      kind: "Workflow",
      name: def.name?.name ?? "",
      inputs,
      outputs,
      topics: [],
    };
  }

  if (def.typed) {
    const inputs = (def.inputs?.items ?? []).map((i) => typedInput(i, ctx));
    const env = bind(inputs);
    return {
      kind: "Process",
      name: def.name.name,
      inputs,
      outputs: (def.outputs?.items ?? []).map((o) => typedOutput(o, env, ctx)),
      topics: (def.topics?.items ?? []).map((t) =>
        entry(
          t.expression.kind === "Binary" && t.expression.operator === ">>"
            ? t.expression.left
            : t.expression,
          env,
          ctx,
        ),
      ),
    };
  }

  const env: Env = new Map();
  const inputs: GenParam[] = [];
  for (const item of def.inputs?.items ?? []) {
    const call = callOf(item.expression);
    const p = call && legacyParam(call, env, ctx);
    if (!p) return { reason: `Can't read the input \`${slice(file, item)}\`.` };
    inputs.push(p);
  }
  const outputs: GenParam[] = [];
  const topics: GenParam[] = [];
  for (const item of def.outputs?.items ?? []) {
    const call = callOf(item.expression);
    const p = call && legacyParam(call, env, ctx);
    if (!call || !p)
      return { reason: `Can't read the output \`${slice(file, item)}\`.` };
    const topic = call.named.some((n) => keyOf(n) === "topic");
    const emit = emitName(call);
    // a topic output with no emit goes only to topics; one with an emit goes to both
    if (topic) topics.push(p);
    if (!topic || emit !== null)
      outputs.push(
        p.components === null && p.name === null && emit !== null
          ? param(emit, p.type)
          : p,
      );
  }
  return { kind: "Process", name: def.name.name, inputs, outputs, topics };
}
