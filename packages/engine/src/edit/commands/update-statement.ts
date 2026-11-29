// UpdateStatement (F-305, UX-41, LA-24, LA-25, AR-21): the Configure form of a chain or a channel factory becomes the
// expression's text. Steps and arguments that are unchanged keep their nodes, so their text and comments stay; the
// receiver and the assigned variable are not edited. The node is found through the projection (its range), and the
// workflow is reprinted once.
import type {
  ChainForm,
  ChainStepRow,
  DeclarationForm,
  Expression,
  FactoryForm,
  MethodCall,
  ScriptSourceFile,
  TextPatch,
  UpdateStatement,
} from "@nf-builder/lang-core";
import {
  chainCalls,
  chainForm,
  factoryForm,
  isFactoryCall,
  unwrapped,
} from "../../form/read-statement";
import { valueSource } from "../../form/value-mode";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { findByRange, replaceNode } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { graphNode, locateWorkflow } from "../workflow";
import { parseStatements } from "./add-statements";
import { problem, refuse as refuseFields } from "./update-common";

const OPERAND = "operand_";

/** `run`'s result, or the message of the refusal it throws. */
function tryParse<T>(run: () => T): { value: T } | { why: string } {
  try {
    return { value: run() };
  } catch (e) {
    if (e instanceof EditRefusal) return { why: e.message };
    throw e;
  }
}

/** The call `text` is, parsed under the file's flags without positions; null with the reason when it isn't one call. */
function parseCall(
  state: EditState,
  file: ScriptSourceFile,
  text: string,
  receiver: string,
): { call: MethodCall } | { why: string } {
  const parsed = tryParse(() =>
    parseStatements(
      state,
      file,
      text,
      (why) => new EditRefusal("invalid", why),
    ),
  );
  if ("why" in parsed) return parsed;
  const statements = parsed.value;
  const [statement, ...rest] = statements;
  const call =
    statement?.kind === "ExpressionStatement" ? statement.expression : null;
  if (
    rest.length > 0 ||
    call?.kind !== "MethodCall" ||
    call.receiver?.kind !== "Variable" ||
    call.receiver.name !== receiver
  )
    return { why: "the text must be the arguments of one call" };
  return { call };
}

/** Whether `name` is an operator the pack lists or the script includes from a plugin. */
function knownOperator(state: EditState, path: string, name: string): boolean {
  if (state.catalogue.operators.some((o) => o.name === name)) return true;
  const binding = state.model.lookup(path, name);
  return (
    binding?.kind === "include" && binding.include.target.kind === "plugin"
  );
}

const sameStep = (a: ChainStepRow, b: ChainStepRow): boolean =>
  JSON.stringify({ ...a, origin: 0 }) === JSON.stringify({ ...b, origin: 0 });

function rewriteChain(
  state: EditState,
  file: ScriptSourceFile,
  expression: Expression,
  form: ChainForm,
  path: string,
  scope: string,
): Expression {
  const { calls, base } = chainCalls(expression);
  const original = chainForm(file, expression);
  if (form.steps.length === 0)
    refuseFields(
      [
        problem(
          "steps",
          null,
          null,
          "A chain needs at least one operator. Delete the node to remove it.",
        ),
      ],
      path,
    );
  let current: Expression = base;
  for (const [i, row] of form.steps.entries()) {
    const at = row.origin === null ? undefined : original.steps[row.origin];
    const kept = row.origin === null ? undefined : calls[row.origin];
    if (at !== undefined && kept !== undefined && sameStep(at, row)) {
      current = { ...kept, receiver: current };
      continue;
    }
    if (row.kind === "code")
      throw new EditRefusal(
        "invalid",
        "A step the form keeps as code can't be changed here. Edit it in the Code tab. Nothing was changed.",
        path,
      );
    if (!isIdentifier(row.operator))
      refuseFields(
        [
          problem(
            "steps",
            i,
            "operator",
            `"${row.operator}" isn't an operator name. Use letters, digits and underscores.`,
          ),
        ],
        path,
      );
    if (
      !knownOperator(state, scope, row.operator) &&
      !(at?.kind === "step" && at.operator === row.operator)
    )
      refuseFields(
        [
          problem(
            "steps",
            i,
            "operator",
            `${row.operator} isn't an operator the pack lists. Pick one from the list.`,
          ),
        ],
        path,
      );
    const head = `${OPERAND}.${row.operator}(${row.args})`;
    const args = parseCall(state, file, head, OPERAND);
    if ("why" in args)
      throw refuseFields([problem("steps", i, "args", `${args.why}.`)], path);
    let call: MethodCall = args.call;
    if (row.closure !== null) {
      const whole = parseCall(
        state,
        file,
        `${head} {\n${row.closure}\n}`,
        OPERAND,
      );
      if ("why" in whole)
        throw refuseFields(
          [problem("steps", i, "closure", `${whole.why}.`)],
          path,
        );
      call = whole.call;
    }
    current = { ...call, receiver: current };
  }
  return current;
}

function rewriteFactory(
  state: EditState,
  file: ScriptSourceFile,
  expression: Expression,
  form: FactoryForm,
  path: string,
): Expression {
  const call = unwrapped(expression) as MethodCall;
  const original = factoryForm(file, expression);
  if (!isIdentifier(form.factory))
    refuseFields(
      [
        problem(
          "factory",
          null,
          null,
          `"${form.factory}" isn't a factory name. Use letters, digits and underscores.`,
        ),
      ],
      path,
    );
  if (
    form.factory !== original.factory &&
    !state.catalogue.factories.some((f) => f.name === form.factory)
  )
    refuseFields(
      [
        problem(
          "factory",
          null,
          null,
          `${form.factory} isn't a channel factory the pack lists. Pick one from the list.`,
        ),
      ],
      path,
    );
  const text = form.args
    .map((a, i) => {
      if (a.name !== "" && !isIdentifier(a.name))
        refuseFields(
          [
            problem(
              "arguments",
              i,
              "name",
              `"${a.name}" isn't an argument name. Use letters, digits and underscores.`,
            ),
          ],
          path,
        );
      const value = valueSource(a.mode, a.value);
      return a.name === "" ? value : `${a.name}: ${value}`;
    })
    .join(", ");
  const parsed = parseCall(
    state,
    file,
    `${OPERAND}.${form.factory}(${text})`,
    OPERAND,
  );
  if ("why" in parsed)
    return refuseFields(
      [problem("arguments", null, null, `${parsed.why}.`)],
      path,
    );
  // the namespace is kept as written
  return { ...parsed.call, receiver: call.receiver };
}

/** The expression `form` makes of `expression`; refuses with the fields at fault. */
export function rewriteStatement(
  state: EditState,
  file: ScriptSourceFile,
  expression: Expression,
  form: DeclarationForm,
  /** The script whose includes name the plugin operators; the file's own when absent (a scratch file has none). */
  scope: string = file.path,
): Expression {
  const path = file.path;
  const e = unwrapped(expression);
  const isFactory = e.kind === "MethodCall" && isFactoryCall(e);
  if (form.kind === "chain" && !isFactory)
    return rewriteChain(state, file, expression, form, path, scope);
  if (form.kind === "factory" && isFactory)
    return rewriteFactory(state, file, expression, form, path);
  throw new EditRefusal(
    "invalid",
    `That form is not for ${isFactory ? "a channel factory" : "an operator chain"}.`,
    path,
  );
}

export function updateStatement(
  state: EditState,
  command: UpdateStatement,
): TextPatch[] {
  const { file, def, projection } = locateWorkflow(state, command.target);
  const node = graphNode(projection, command.node);
  if (node.kind !== "chain" && node.kind !== "factory")
    throw new EditRefusal(
      "invalid",
      `${node.label} isn't an operator chain or a channel factory, so the form can't edit it.`,
      file.path,
    );
  const expression = findByRange(def, node.range);
  if (expression === null || unwrapped(expression).kind !== "MethodCall")
    throw new EditRefusal(
      "invalid",
      `${node.label} is written in a way the form can't edit (with pipes, for example). Edit it in the Code tab.`,
      file.path,
    );
  const next = rewriteStatement(state, file, expression, command.form);
  const edit = reprintDeclaration(
    file,
    def,
    replaceNode(def, expression, next),
    state.parser.printer,
  );
  return [{ kind: "edit", path: file.path, edits: [edit] }];
}
