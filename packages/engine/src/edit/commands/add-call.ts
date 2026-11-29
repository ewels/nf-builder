import {
  type AddCall,
  type MethodCall,
  NO_RANGE,
  type ScriptNode,
  type ScriptSourceFile,
  type Section,
  type Statement,
  type TextPatch,
  type WorkflowDef,
  walk,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { call, expressionStatement } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { locateWorkflow, mentionedNames } from "../workflow";
import { parseStatements } from "./add-statements";

const CALLABLE = new Set(["Process", "Workflow", "Agent"]);
const CALLABLE_HEADS = new Set(["process", "workflow", "agent"]);

const callable = (d: ScriptNode): boolean =>
  CALLABLE.has(d.kind) ||
  (d.kind === "Unparsed" && CALLABLE_HEADS.has(d.head?.keyword ?? ""));

const isProcess = (d: ScriptNode | null): boolean =>
  d !== null &&
  (d.kind === "Process" ||
    (d.kind === "Unparsed" && d.head?.keyword === "process"));

/** Whether the workflow already calls `name` (a call, a pipe or a mention of its outputs). */
export function callsAlready(def: WorkflowDef, name: string): boolean {
  if (mentionedNames(def).has(name)) return true;
  let found = false;
  walk(def, (node) => {
    if (node.kind !== "MethodCall") return undefined;
    const c = node as MethodCall;
    if (
      c.receiver === null &&
      c.method.kind === "Identifier" &&
      c.method.name === name
    )
      found = true;
    return undefined;
  });
  return found;
}

/** Whether the script a pipeline include points to declares params. */
function pipelineHasParams(
  state: EditState,
  target: { readonly kind: string; readonly path?: string | null },
): boolean {
  if (target.kind !== "file" || !target.path) return false;
  const ast = state.model.file(target.path)?.source.ast;
  if (ast?.kind !== "Script") return false;
  const block = ast.body.find((i) => i.kind === "ParamsBlock");
  return block?.kind === "ParamsBlock" && block.params.length > 0;
}

/** `callee(arguments)` parsed under the file's feature flags; refuses arguments that don't parse (AR-24). */
function callWithArguments(
  state: EditState,
  file: ScriptSourceFile,
  callee: string,
  args: string,
  refuse: (why: string) => EditRefusal,
): Statement {
  const [statement, ...rest] = parseStatements(
    state,
    file,
    `${callee}(${args})`,
    (why) => refuse(`its arguments can't be used: ${why}`),
  );
  const only =
    statement?.kind === "ExpressionStatement" ? statement.expression : null;
  if (
    rest.length > 0 ||
    only?.kind !== "MethodCall" ||
    only.receiver !== null ||
    only.method.kind !== "Identifier" ||
    only.method.name !== callee
  )
    throw refuse("its arguments must be the arguments of one call");
  return statement as Statement;
}

/** Appends a bare `CALLEE()` to the target workflow's `main`, creating the section when it has none. */
export function addCall(state: EditState, command: AddCall): TextPatch[] {
  const { file, def } = locateWorkflow(state, command.target);
  const { callee } = command;
  const binding = state.model.lookup(file.path, callee);
  const refuse = (why: string) =>
    new EditRefusal(
      "invalid",
      `${callee} can't be called here: ${why}.`,
      file.path,
    );
  if (!binding) throw refuse("it isn't defined or included in this file");
  if (binding.kind === "declaration") {
    const d = binding.declaration;
    if (!callable(d)) throw refuse("it isn't a process, workflow or agent");
    if (d === def) throw refuse("a workflow can't call itself");
  } else {
    if (binding.include.target.kind === "plugin")
      throw refuse("it comes from a plugin");
    const d = binding.entry.declaration;
    if (d !== null && !callable(d))
      throw refuse("it isn't a process, workflow or agent");
  }
  const target =
    binding.kind === "declaration"
      ? binding.declaration
      : binding.entry.declaration;
  // lint wants a record for a pipeline that has params (`GREET()` is an error, upstream bug 32), so a bare call is refused
  if (
    binding.kind === "include" &&
    binding.entry.pipeline &&
    (command.arguments ?? "").trim() === "" &&
    pipelineHasParams(state, binding.include.target)
  )
    throw refuse(
      "it is a pipeline with params, which lint wants called with a record of them (use Include pipeline, or give the arguments)",
    );
  // Nextflow fails at run time when a process is called twice in one workflow; lint doesn't (oracle case f111-addcall-twice)
  if (isProcess(target) && callsAlready(def, callee))
    throw new EditRefusal(
      "invalid",
      `\`${callee}\` is already called in ${def.name ? `workflow \`${def.name.name}\`` : "the entry workflow"}; Nextflow can call a process only once per workflow. Include it again under another name (\`include { ${callee} as ${callee}_2 }\`) to call it twice.`,
      file.path,
    );
  const statement: Statement =
    command.arguments === undefined || command.arguments.trim() === ""
      ? expressionStatement(call(callee, []))
      : callWithArguments(state, file, callee, command.arguments, refuse);
  const main: Section<Statement> = def.main
    ? { ...def.main, items: [...def.main.items, statement] }
    : {
        kind: "Section",
        label: "main",
        labelRange: null,
        items: [statement],
        range: NO_RANGE,
      };
  const edit = reprintDeclaration(
    file,
    def,
    { ...def, main },
    state.parser.printer,
  );
  return [{ kind: "edit", path: file.path, edits: [edit] }];
}
