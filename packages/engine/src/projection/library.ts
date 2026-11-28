// The dataflow library: operators, factories, functions and typed outputs, all read from the pack's script catalogue
// (LA-02: no version literals here). Result types follow the declared signatures with generic substitution, as nf-lang's
// type checker does; `DataflowOpResolver` only refines `combine`, `groupBy` and `join`, which this doesn't (Apache-2.0,
// see docs/licences.md).

import type {
  CatalogueEntry,
  Dataflow,
  FlowType,
  LegacyOperator,
  OperatorEntry,
  ScriptCatalogue,
  Signature,
  TypeExpr,
} from "@nf-builder/lang-core";
import { parseTypeText, UNKNOWN, WILDCARD, wrapFlow } from "./types";

export interface OperatorArguments {
  /** Positional arguments that aren't closures, in order; null when the type is unknown. */
  readonly positional: readonly (FlowType | null)[];
  /** Named arguments are present; together they count as one `Map` argument. */
  readonly named: boolean;
  readonly closures: number;
}

export interface DataflowLibrary {
  isFactory(namespace: string, name: string): boolean;
  /** A catalogue operator of the receiver's dataflow type; an unknown (or plain) receiver accepts either. */
  isOperator(name: string, receiver: Dataflow | null): boolean;
  factoryType(
    name: string,
    args: readonly (TypeExpr | null)[],
    named: boolean,
  ): FlowType;
  /**
   * The parameters of the first overload a factory call fits (for port labels); null when none fits. `argumentCount`
   * counts positional arguments other than closures. A leading `Map` parameter (options) is optional and is the
   * target of named arguments; a closure parameter takes no positional argument.
   */
  factoryParameterNames(
    name: string,
    argumentCount: number,
  ): {
    readonly options: string | null;
    readonly positional: readonly string[];
  } | null;
  operatorType(
    name: string,
    receiver: FlowType,
    args: OperatorArguments,
  ): FlowType | "void";
  /** The parameter names of the first overload an operator call fits (for port labels); null when none fits. */
  parameterNames(
    name: string,
    receiver: FlowType,
    args: OperatorArguments,
  ): readonly string[] | null;
  /** The return type of a catalogue function (`file` gives `Path`); null for `void` or an unknown name. */
  functionType(name: string): TypeExpr | null;
  /** `stdout`, `env` and `eval` in a typed output. */
  typedOutputType(name: string): TypeExpr | null;
  /** A legacy-only operator from the pack (F-107): `first`, `concat`, `set`... */
  isLegacyOperator(name: string): boolean;
  /** The documented result kind of a legacy-only operator; null for any other name. */
  legacyResult(name: string): LegacyOperator["result"] | null;
}

const isGeneric = (name: string): boolean => /^[A-Z]$/.test(name);
const baseName = (type: string): string => type.replace(/<.*$/, "");

function substitute(type: TypeExpr, element: TypeExpr | null): TypeExpr {
  if (type.args.length === 0 && isGeneric(type.name))
    return type.name === "E" || type.name === "V"
      ? (element ?? WILDCARD)
      : WILDCARD;
  return { ...type, args: type.args.map((a) => substitute(a, element)) };
}

/** A return type text as a flow type; `void` is null. A top-level `?` element is "not known". */
function flowOf(returns: string, element: TypeExpr | null): FlowType | null {
  if (returns === "void") return null;
  const type = substitute(parseTypeText(returns), element);
  if (type.name === "Channel" || type.name === "Value") {
    const inner = type.args[0] ?? null;
    return wrapFlow(
      type.name === "Channel" ? "channel" : "value",
      inner === null || inner.name === "?" ? null : inner,
    );
  }
  return wrapFlow("plain", type);
}

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** The result of several candidate overloads: a type they all agree on, else their shared kind, else unknown. */
function merge(results: readonly (FlowType | null)[]): FlowType | "void" {
  if (results.length === 0) return UNKNOWN;
  if (results.every((r) => r === null)) return "void";
  const flows = results.filter((r): r is FlowType => r !== null);
  if (flows.length !== results.length) return UNKNOWN;
  const [first] = flows as [FlowType, ...FlowType[]];
  if (flows.every((f) => same(f, first))) return first;
  const kind = first.dataflow;
  return kind !== null && flows.every((f) => f.dataflow === kind)
    ? wrapFlow(kind, null)
    : UNKNOWN;
}

const isMap = (type: string): boolean => baseName(type) === "Map";

/** Whether a known argument kind is ruled out by a `Channel` or `Value` parameter. */
function kindFits(parameter: string, argument: FlowType | null): boolean {
  const base = baseName(parameter);
  if (argument === null || argument.dataflow === null) return true;
  if (base === "Channel") return argument.dataflow === "channel";
  if (base === "Value") return argument.dataflow === "value";
  return true;
}

function operatorCandidates(
  entries: readonly OperatorEntry[],
  args: OperatorArguments,
): Signature[] {
  const total = args.positional.length + (args.named ? 1 : 0) + args.closures;
  const fits = (s: Signature): boolean => {
    if (s.parameters.length !== total) return false;
    const [first] = s.parameters;
    if (args.named && !(first && isMap(first.type))) return false;
    const offset = args.named ? 1 : 0;
    return args.positional.every((a, i) => {
      const p = s.parameters[i + offset];
      return p === undefined || kindFits(p.type, a);
    });
  };
  const all = entries.flatMap((e) => e.signatures).filter(fits);
  if (args.named) return all;
  // a leading Map parameter takes named arguments; use it for positional ones only when nothing else fits
  const rest = all.filter(
    (s) => !(s.parameters[0] && isMap(s.parameters[0].type)),
  );
  return rest.length > 0 ? rest : all;
}

function returnOf(entry: CatalogueEntry | undefined): TypeExpr | null {
  if (entry === undefined) return null;
  const returns = new Set(entry.signatures.map((s) => s.returns));
  const [only] = [...returns];
  return returns.size === 1 && only !== undefined && only !== "void"
    ? parseTypeText(only)
    : null;
}

function factoryArgumentTypes(
  signature: Signature,
  args: readonly (TypeExpr | null)[],
  named: boolean,
): readonly (TypeExpr | null)[] {
  // `E` and `V` come from the arguments passed for a parameter of exactly that type
  const found: (TypeExpr | null)[] = [];
  const offset = named ? 1 : 0;
  args.forEach((arg, i) => {
    const parameter =
      signature.parameters[
        Math.min(i + offset, signature.parameters.length - 1)
      ];
    if (parameter === undefined) return;
    const text = parameter.type.replace(/\.\.\.$/, "");
    if (text === "E" || text === "V") found.push(arg);
  });
  return found;
}

function makeLibrary(
  catalogue: ScriptCatalogue,
  legacy: readonly LegacyOperator[],
): DataflowLibrary {
  const byName = (entries: readonly CatalogueEntry[]) =>
    new Map(entries.map((e) => [e.name, e]));
  const channel = new Map<string, OperatorEntry[]>();
  const value = new Map<string, OperatorEntry[]>();
  for (const entry of catalogue.operators) {
    const table = entry.receiver === "Channel" ? channel : value;
    table.set(entry.name, [...(table.get(entry.name) ?? []), entry]);
  }
  const factories = byName(catalogue.factories);
  const functions = byName(catalogue.functions);
  const typedOutputs = byName(catalogue.processSections.typedOutputs);
  const legacyByName = new Map(legacy.map((o) => [o.name, o.result]));
  // a plain or unknown receiver takes operators of either type
  const operatorsFor = (
    name: string,
    receiver: Dataflow | null,
  ): OperatorEntry[] => [
    ...(receiver === "value" ? [] : (channel.get(name) ?? [])),
    ...(receiver === "channel" ? [] : (value.get(name) ?? [])),
  ];
  return {
    isFactory: (namespace, name) =>
      (namespace === "channel" || namespace === "Channel") &&
      factories.has(name),
    isOperator: (name, receiver) =>
      legacyByName.has(name) || operatorsFor(name, receiver).length > 0,
    factoryType(name, args, named) {
      const entry = factories.get(name);
      if (entry === undefined) return UNKNOWN;
      const total = args.length + (named ? 1 : 0);
      const exact = entry.signatures.filter((s) =>
        s.varargs
          ? total >= s.parameters.length - 1
          : s.parameters.length === total,
      );
      const candidates = exact.length > 0 ? exact : entry.signatures;
      return merge(
        candidates.map((s) => {
          const types = factoryArgumentTypes(s, args, named);
          const [first] = types;
          const element =
            first !== undefined &&
            first !== null &&
            types.every((x) => same(x, first))
              ? first
              : null;
          return flowOf(s.returns, element);
        }),
      ) as FlowType;
    },
    factoryParameterNames(name, argumentCount) {
      const entry = factories.get(name);
      if (entry === undefined) return null;
      const split = (s: Signature) => {
        const [head] = s.parameters;
        const options = head?.type.startsWith("Map") ? head : undefined;
        return {
          options: options?.name ?? null,
          positional: s.parameters
            .filter((p) => p !== options && p.type !== "Closure")
            .map((p) => p.name),
        };
      };
      for (const s of entry.signatures) {
        const parts = split(s);
        const count = parts.positional.length;
        if (s.varargs ? argumentCount >= count - 1 : count === argumentCount)
          return parts;
      }
      return null;
    },
    operatorType(name, receiver, args) {
      const entries = operatorsFor(name, receiver.dataflow);
      const candidates = operatorCandidates(entries, args);
      if (candidates.length > 0)
        return merge(
          candidates.map((s) => flowOf(s.returns, receiver.element)),
        );
      // no overload fits the argument count: keep the kind all of them share (legacy calls may pass other arguments)
      const kinds = merge(
        entries
          .flatMap((e) => e.signatures)
          .map((s) => flowOf(s.returns, null)),
      );
      return kinds === "void" || kinds.dataflow === null
        ? kinds
        : wrapFlow(kinds.dataflow, null);
    },
    parameterNames(name, receiver, args) {
      const [first] = operatorCandidates(
        operatorsFor(name, receiver.dataflow),
        args,
      );
      return first === undefined ? null : first.parameters.map((p) => p.name);
    },
    functionType: (name) => returnOf(functions.get(name)),
    typedOutputType: (name) => returnOf(typedOutputs.get(name)),
    isLegacyOperator: (name) => legacyByName.has(name),
    legacyResult: (name) => legacyByName.get(name) ?? null,
  };
}

const libraries = new WeakMap<
  ScriptCatalogue,
  WeakMap<readonly LegacyOperator[], DataflowLibrary>
>();
const noLegacy: readonly LegacyOperator[] = [];

/** The library for a catalogue and the pack's legacy operators, memoised per pair. */
export function dataflowLibrary(
  catalogue: ScriptCatalogue,
  legacy: readonly LegacyOperator[] = noLegacy,
): DataflowLibrary {
  let byLegacy = libraries.get(catalogue);
  if (byLegacy === undefined) {
    byLegacy = new WeakMap();
    libraries.set(catalogue, byLegacy);
  }
  let library = byLegacy.get(legacy);
  if (library === undefined) {
    library = makeLibrary(catalogue, legacy);
    byLegacy.set(legacy, library);
  }
  return library;
}
