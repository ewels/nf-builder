// The plan behind "drop on a node to add a take or input" (UX-25, UX-51, F-320, ADR 0077): for an output port dragged
// over a call node, the commands that add a matching input (typed process) or take (named workflow) and connect it.
// Pure: it reads the project and plans, and `EditRefusal` carries the reason when there is nothing to offer.
import type {
  EditCommand,
  FlowType,
  InputRow,
  PortRef,
  ScriptSourceFile,
  TypedProcess,
  TypeExpr,
  WorkflowDef,
} from "@nf-builder/lang-core";
import { resolveCallee } from "../details/declaration";
import { processForm } from "../form/read-process";
import { formatFlowType, formatType } from "../projection/types";
import type { EditState } from "./apply";
import {
  builtinNames,
  freshName,
  isIdentifier,
  namesIn,
  namesInWorkflow,
} from "./names";
import { EditRefusal } from "./refusal";
import { locateWorkflow, portOf, referenceTo } from "./workflow";

/** The output port `from` of the workflow `path`/`workflow` (null for the entry workflow), held over the call node `node`. */
export interface PortDropRequest {
  readonly path: string;
  readonly workflow: string | null;
  readonly from: PortRef;
  readonly node: string;
}

/** What a drop would do: `commands` apply as one group, the last one being the `Connect`. */
export interface PortDropPlan {
  readonly offer: "input" | "take";
  /** The new input or take. */
  readonly name: string;
  /** Its type text: `Path` for an input, `Channel<Path>` for a take; null for a take of a legacy workflow. */
  readonly type: string | null;
  /** The history label, "Add input greeting_file and connect". */
  readonly label: string;
  readonly commands: readonly EditCommand[];
}

const refuse = (message: string, path: string | null = null) =>
  new EditRefusal("invalid", message, path);

/** Every identifier of `text`, for rows the form keeps as written. */
const wordsOf = (text: string): string[] =>
  text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];

/** The element type a new input or take can be typed with; null when the source's type isn't known. */
function knownElement(type: FlowType | null): TypeExpr | null {
  const element = type?.element ?? null;
  return element === null || element.name === "?" ? null : element;
}

/**
 * The name the new port gets: the variable the edge would read, else the port id when it says something (not `out`,
 * `$n` or `[n]`), else the source's label in lower case; then a free name (`_2`, `_3`, ...) among `taken`.
 */
function newName(
  def: WorkflowDef,
  from: PortRef,
  projection: Parameters<typeof portOf>[0],
  scopeNames: ReadonlySet<string>,
  taken: ReadonlySet<string>,
  fallback: string,
): string {
  const { node, port } = portOf(projection, from, "outputs");
  const reference = referenceTo(def, node, port, scopeNames);
  const byPort = /^(out|\$\d+|\[\d+\])$/.test(port.id) ? null : port.id;
  const byLabel = node.label.toLowerCase().replace(/[^A-Za-z0-9_]/g, "_");
  // with several outputs the variable names the whole result, so the output's own name comes first
  const candidates =
    node.outputs.length > 1
      ? [byPort, reference.variable, byLabel]
      : [reference.variable, byPort, byLabel];
  const base =
    candidates.find((c): c is string => c !== null && isIdentifier(c)) ??
    fallback;
  return freshName(base, taken);
}

/** A new typed input row, with no description yet (F-311). */
function inputRow(name: string, element: TypeExpr): InputRow {
  return {
    origin: null,
    kind: "named",
    name,
    type: formatType({ ...element, nullable: false }),
    nullable: element.nullable,
    description: "",
  };
}

/** Plans the add and the connect, or refuses with why the node offers nothing (UX-25, UX-51). */
export function portDropPlan(
  state: EditState,
  request: PortDropRequest,
): PortDropPlan {
  const target = { path: request.path, workflow: request.workflow };
  const { file, def, projection } = locateWorkflow(state, target);
  const { node: source, port: out } = portOf(
    projection,
    request.from,
    "outputs",
  );
  const to = projection.nodes.find((n) => n.id === request.node);
  if (!to)
    throw new EditRefusal("not-found", `There is no node ${request.node}.`);
  if (to.id === source.id)
    throw refuse(`${source.label} can't be connected to itself.`);
  if (to.kind !== "call")
    throw refuse(
      `${to.label} isn't a process or workflow call, so it takes no new input.`,
    );
  const { callee } = to;
  const adds = callee.kind === "workflow" ? "take" : "input";
  if (callee.module !== null)
    throw refuse(
      `Registry modules are read-only. Make a local copy first, then add the ${adds}.`,
    );
  if (callee.status === "unresolved" || callee.path === null)
    throw refuse(`${callee.name} isn't found in the project.`);
  if (callee.status === "unparsed")
    throw refuse(
      `${callee.name} has code that doesn't parse. Fix it in the Code tab first.`,
    );
  if (callee.kind !== "process" && callee.kind !== "workflow")
    throw refuse(
      `${callee.name} is ${callee.kind === "agent" ? "an agent" : "a pipeline"}, so it takes no new input here.`,
    );
  if (callee.kind === "process" && callee.typed === false)
    throw refuse("Add inputs to legacy processes in the Code view.");

  const { path } = callee;
  const declaration = resolveCallee(
    state.model,
    file.path,
    callee.name,
  )?.declaration;
  const targetFile = state.model.file(path);
  if (!declaration || targetFile?.source.language !== "nextflow")
    throw refuse(`${callee.name} isn't found in the project.`);
  const element = knownElement(out.type);

  const scope = state.model.file(file.path)?.scope.keys() ?? [];
  const scopeNames = new Set([
    ...namesInWorkflow(def),
    ...scope,
    ...builtinNames(state.catalogue),
  ]);
  const connect = (name: string): EditCommand => ({
    kind: "connect",
    target,
    from: request.from,
    to: { node: to.id, port: name },
  });

  if (callee.kind === "process") {
    if (declaration.kind !== "Process" || !declaration.typed)
      throw refuse(`${callee.name} isn't found in ${path}.`);
    if (element === null)
      throw refuse(
        "This output's type isn't known, so the input can't be typed.",
      );
    const form = processForm(
      targetFile.source as ScriptSourceFile,
      declaration as TypedProcess,
      state.catalogue,
    );
    // every name the process declares or reads, the rows kept as written included
    const taken = new Set([
      ...builtinNames(state.catalogue),
      ...namesIn(declaration),
      ...form.inputs.flatMap((r) =>
        r.kind === "named"
          ? [r.name]
          : r.kind === "record"
            ? r.fields.map((f) => f.name)
            : wordsOf(r.text),
      ),
      ...form.outputs.map((r) => r.name),
      ...form.stage.map((r) => r.directive),
    ]);
    const name = newName(
      def,
      request.from,
      projection,
      scopeNames,
      taken,
      "input",
    );
    const row = inputRow(name, element);
    return {
      offer: "input",
      name,
      type: formatType(element),
      label: `Add input ${name} and connect`,
      commands: [
        {
          kind: "updateDeclaration",
          path: path,
          name: declaration.name.name,
          form: { ...form, inputs: [...form.inputs, row] },
        },
        connect(name),
      ],
    };
  }

  if (declaration.kind !== "Workflow" || declaration.name === null)
    throw refuse(`${callee.name} isn't found in ${path}.`);
  let type: string | null = null;
  if (declaration.typed) {
    if (element === null || out.type === null)
      throw refuse(
        "This output's type isn't known, so the take can't be typed.",
      );
    type = formatFlowType(out.type);
  }
  const emitted = (declaration.emits?.items ?? []).flatMap((i) =>
    i.kind === "NamedOutput" ? [i.name.name] : [],
  );
  const taken = new Set([
    ...builtinNames(state.catalogue),
    ...namesIn(declaration),
    ...emitted,
  ]);
  const name = newName(
    def,
    request.from,
    projection,
    scopeNames,
    taken,
    "take",
  );
  return {
    offer: "take",
    name,
    type,
    label: `Add take ${name} and connect`,
    commands: [
      {
        kind: "addTake",
        target: { path: path, workflow: declaration.name.name },
        name,
        type,
      },
      connect(name),
    ],
  };
}
