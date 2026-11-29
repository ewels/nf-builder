// InsertOperator (F-308, UX-15, AR-21, ADR 0008): the argument an input port reads, `E`, becomes `E.<operator><text>`, so
// an edge into a chain's receiver prepends and an edge out of an inline chain appends, and a chain stays one node.
import {
  type Expression,
  type InsertOperator,
  type MethodCall,
  NO_RANGE,
  type Parenthesized,
  type ScriptSourceFile,
  type TextPatch,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { findByRange, replaceNode } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { locateWorkflow, portOf } from "../workflow";
import { parseStatements } from "./add-statements";

const OPERAND = "operand_";

/** Kinds that need parentheses before `.name` is appended. */
const NEEDS_PARENS = new Set([
  "Unary",
  "Binary",
  "Cast",
  "TypeTest",
  "Ternary",
  "Elvis",
  "Number",
  "Closure",
]);

/** The text after `.<operator>` in the palette; null for a name it doesn't list. */
function paletteInsert(state: EditState, operator: string): string | null {
  for (const category of state.palette.categories)
    for (const group of category.groups ?? [])
      for (const item of group.items)
        if (
          item.kind === "operator" &&
          item.name === operator &&
          typeof item.insert === "string"
        )
          return item.insert;
  return null;
}

/** Whether `operator` is a name the script includes from a plugin. */
function pluginOperator(
  state: EditState,
  path: string,
  operator: string,
): boolean {
  const binding = state.model.lookup(path, operator);
  return (
    binding?.kind === "include" && binding.include.target.kind === "plugin"
  );
}

function parenthesised(expression: Expression): Parenthesized {
  return { kind: "Parenthesized", expression, range: NO_RANGE };
}

/** The operator call `.<operator><insert>` on `operand`, parsed under the file's feature flags. */
function operatorCall(
  state: EditState,
  file: ScriptSourceFile,
  operator: string,
  insert: string,
  operand: Expression,
  refuse: (why: string) => EditRefusal,
): MethodCall {
  const [statement, ...rest] = parseStatements(
    state,
    file,
    `${OPERAND}.${operator}${insert}`,
    (why) => refuse(`its text can't be used: ${why}`),
  );
  const call =
    statement?.kind === "ExpressionStatement" ? statement.expression : null;
  if (
    rest.length > 0 ||
    call?.kind !== "MethodCall" ||
    call.receiver?.kind !== "Variable" ||
    call.receiver.name !== OPERAND
  )
    throw refuse("its text must be the arguments of one call");
  return {
    ...call,
    receiver: NEEDS_PARENS.has(operand.kind) ? parenthesised(operand) : operand,
  };
}

/** Inserts `command.operator` into the edge that feeds the input port `command.to` (F-308). */
export function insertOperator(
  state: EditState,
  command: InsertOperator,
): TextPatch[] {
  const { file, def, projection } = locateWorkflow(state, command.target);
  const { operator } = command;
  const refuse = (why: string) =>
    new EditRefusal(
      "invalid",
      `${operator} can't be inserted here: ${why}`,
      file.path,
    );
  const { node, port } = portOf(projection, command.to, "inputs");
  const plugin = pluginOperator(state, file.path, operator);
  const insert = paletteInsert(state, operator) ?? (plugin ? "()" : null);
  if (insert === null) throw refuse("it isn't an operator the palette offers.");

  const edges = projection.edges.filter(
    (e) => e.to.node === node.id && e.to.port === port.id,
  );
  if (edges.some((e) => !e.direct))
    throw refuse(
      "the value is read inside another expression, not passed as an argument. Change it in the code.",
    );
  if (node.kind === "code")
    throw refuse(
      `${node.label} is code the graph can't rewrite. Change it in the code.`,
    );
  if (edges.length === 0)
    throw refuse(`nothing is connected to ${port.label} of ${node.label}.`);
  const byName = `${node.label} is fed by name, so there is no expression to add it to. Change it in the code.`;
  if (port.argument === null)
    throw refuse(
      node.kind === "emit" || node.kind === "output"
        ? byName
        : `${node.label} reads ${port.label} some other way than as an argument (a pipe, for example). Change it in the code.`,
    );

  // a catalogue operator has to exist for what the edge carries (a plugin's operator is not checked)
  if (!plugin) {
    for (const { type } of edges) {
      const receiver =
        type.dataflow === "value"
          ? "Value"
          : type.dataflow === "channel"
            ? "Channel"
            : null;
      if (type.dataflow === "plain")
        throw new EditRefusal(
          "invalid",
          `${operator} works on channels and values; this edge carries a plain value.`,
          file.path,
        );
      const known = state.catalogue.operators.some(
        (o) =>
          o.name === operator && (receiver === null || o.receiver === receiver),
      );
      if (!known)
        throw new EditRefusal(
          "invalid",
          receiver === "Value"
            ? `${operator} works on channels; this edge carries a value.`
            : `${operator} works on values; this edge carries a channel.`,
          file.path,
        );
    }
  }

  const old = findByRange(def, port.argument);
  if (!old && (node.kind === "emit" || node.kind === "output"))
    throw refuse(byName);
  if (!old)
    throw new EditRefusal(
      "internal",
      "The argument to insert into was not found.",
      file.path,
    );
  if (old.kind === "IncompleteExpression")
    throw refuse("the argument isn't finished. Fix it in the code.");
  const next = replaceNode(
    def,
    old,
    operatorCall(state, file, operator, insert, old, refuse),
  );
  const edit = reprintDeclaration(file, def, next, state.parser.printer);
  return [{ kind: "edit", path: file.path, edits: [edit] }];
}
