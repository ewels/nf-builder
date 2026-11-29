// The Configure forms of a chain and a channel factory (F-305, UX-41, LA-24, LA-25), read from the expression the node
// stands for. Operators and arguments are shown as written; a closure is the text between its braces. A step the form
// can't model stays a code row.
import type {
  ChainForm,
  ChainStepRow,
  Expression,
  FactoryArgRow,
  FactoryForm,
  MethodCall,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { readValueMode } from "./value-mode";

export const unwrapped = (e: Expression): Expression =>
  e.kind === "Parenthesized" ? unwrapped(e.expression) : e;

const slice = (file: ScriptSourceFile, r: { start: number; end: number }) =>
  file.text.slice(r.start, r.end);

/** `channel.of(...)`: a call on the `channel` namespace (a legacy script's `Channel.from` too). */
export function isFactoryCall(call: MethodCall): boolean {
  const receiver = call.receiver;
  return (
    receiver?.kind === "Variable" &&
    call.method.kind === "Identifier" &&
    (receiver.name === "channel" || receiver.name === "Channel")
  );
}

/** What an expression is as a graph statement the forms edit: a factory call, an operator chain, or neither. */
export function statementKind(
  expression: Expression,
): "chain" | "factory" | null {
  const e = unwrapped(expression);
  if (e.kind !== "MethodCall" || e.receiver === null) return null;
  return isFactoryCall(e) ? "factory" : "chain";
}

/** The calls of a chain, first to last, and the value they start from. */
export function chainCalls(expression: Expression): {
  calls: MethodCall[];
  base: Expression;
} {
  const calls: MethodCall[] = [];
  let at: Expression = unwrapped(expression);
  while (
    at.kind === "MethodCall" &&
    at.receiver !== null &&
    !isFactoryCall(at)
  ) {
    calls.unshift(at);
    at = unwrapped(at.receiver);
  }
  return { calls, base: at };
}

/** The closure's text between its braces, trimmed. */
const closureText = (
  file: ScriptSourceFile,
  closure: { range: { start: number; end: number } },
): string =>
  file.text.slice(closure.range.start + 1, closure.range.end - 1).trim();

/** One step of a chain as a row: `origin` is its position in the chain. */
export function stepRow(
  file: ScriptSourceFile,
  call: MethodCall,
  origin: number,
): ChainStepRow {
  const plain =
    call.method.kind === "Identifier" &&
    (call.navigation === "." || call.navigation === null) &&
    call.closures.length <= 1;
  if (!plain)
    return {
      origin,
      kind: "code",
      text: `.${slice(file, { start: call.method.range.start, end: call.range.end })}`,
    };
  const closure = call.closures[0];
  return {
    origin,
    kind: "step",
    operator: (call.method as { name: string }).name,
    args: call.args.map((a) => slice(file, a.range)).join(", "),
    closure: closure === undefined ? null : closureText(file, closure),
  };
}

export function chainForm(
  file: ScriptSourceFile,
  expression: Expression,
): ChainForm {
  const { calls, base } = chainCalls(expression);
  return {
    kind: "chain",
    receiver: slice(file, base.range),
    steps: calls.map((c, i) => stepRow(file, c, i)),
  };
}

export function factoryForm(
  file: ScriptSourceFile,
  expression: Expression,
): FactoryForm {
  const call = unwrapped(expression) as MethodCall;
  const args: FactoryArgRow[] = call.args.map((a, origin) => {
    const named = a.kind === "NamedArgument";
    const value = readValueMode(named ? a.value : a, file, false);
    return {
      origin,
      name: named
        ? a.name.kind === "Identifier"
          ? a.name.name
          : a.name.value
        : "",
      mode: value.mode,
      value: value.text,
    };
  });
  return {
    kind: "factory",
    namespace: (call.receiver as { name: string }).name,
    factory: (call.method as { name: string }).name,
    args,
  };
}

/** The form of `expression` as the kind of graph node it is; null for anything else. */
export function statementForm(
  file: ScriptSourceFile,
  expression: Expression,
): ChainForm | FactoryForm | null {
  const kind = statementKind(expression);
  if (kind === "factory") return factoryForm(file, expression);
  return kind === "chain" ? chainForm(file, expression) : null;
}
