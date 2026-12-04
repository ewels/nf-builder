import type {
  CreateAgent,
  CreateProcess,
  CreateWorkflow,
  ScriptSourceFile,
  TextPatch,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { definitionPath, isIdentifier, relativeSource } from "../names";
import { includeOf } from "../nodes";
import { EditRefusal } from "../refusal";
import { includeInsertion } from "../splice";

const STATEMENT_KINDS = new Set([
  "Block",
  "ExpressionStatement",
  "VariableDeclaration",
  "Assignment",
  "If",
  "TryCatch",
  "Return",
  "Throw",
  "Assert",
  "EmptyStatement",
]);

type Kind = "process" | "workflow";

/** What a definition is called in messages, and the text of its script. */
interface Variant {
  readonly kind: Kind;
  readonly noun: string;
  readonly text: (name: string) => string;
}

/** The script `caller` when an include can be added to it; refuses a missing file, a non-script and top-level statements. */
export function includableScript(
  state: EditState,
  caller: string,
): ScriptSourceFile {
  const file = state.model.file(caller)?.source;
  if (!file)
    throw new EditRefusal("not-found", `There is no file ${caller}.`, caller);
  if (
    file.language !== "nextflow" ||
    (file.status !== "modelled" && file.status !== "partial")
  )
    throw new EditRefusal(
      "invalid",
      `${caller} isn't a Nextflow script the builder can add an include to.`,
      caller,
    );
  if (file.ast?.body.some((i) => STATEMENT_KINDS.has(i.kind)))
    throw new EditRefusal(
      "invalid",
      `${caller} has statements outside a workflow block, and Nextflow doesn't allow an include next to them. Move them into a workflow first.`,
      caller,
    );
  return file;
}

/** A new typed process in `modules/local/<name>/main.nf`, included from the caller (LA-12). It adds no call. */
export const createProcess = (
  state: EditState,
  command: CreateProcess,
): TextPatch[] =>
  createDefinition(state, command, {
    kind: "process",
    noun: "process",
    text:
      command.variant === "exec"
        ? state.scaffold.execProcess
        : state.scaffold.process,
  });

/** A new named workflow in `subworkflows/local/<name>/main.nf`, included from the caller (LA-12, F-301). It adds no call. */
export const createWorkflow = (
  state: EditState,
  command: CreateWorkflow,
): TextPatch[] =>
  createDefinition(state, command, {
    kind: "workflow",
    noun: "workflow",
    text: state.scaffold.workflow,
  });

/** A new agent in `modules/local/<name>/main.nf`, included from the caller (F-314, LA-12). It adds no call. */
export const createAgent = (
  state: EditState,
  command: CreateAgent,
): TextPatch[] =>
  createDefinition(state, command, {
    kind: "process",
    noun: "agent",
    text: state.scaffold.agent,
  });

function createDefinition(
  state: EditState,
  command: CreateProcess | CreateWorkflow | CreateAgent,
  { kind, noun, text }: Variant,
): TextPatch[] {
  const { name, caller } = command;
  if (!isIdentifier(name))
    throw new EditRefusal(
      "invalid",
      `"${name}" isn't a valid ${noun} name. Use letters, digits and underscores, starting with a letter or underscore.`,
    );
  const file = includableScript(state, caller);
  const path = definitionPath(kind, name);
  if (state.model.allPaths().includes(path))
    throw new EditRefusal(
      "invalid",
      `${path} already exists. Pick another ${noun} name.`,
      path,
    );
  if (state.model.lookup(caller, name))
    throw new EditRefusal(
      "invalid",
      `${name} is already defined or included in ${caller}. Pick another ${noun} name.`,
      caller,
    );
  const include = includeOf(name, relativeSource(caller, path));
  return [
    { kind: "create", path, text: text(name) },
    {
      kind: "edit",
      path: caller,
      edits: [includeInsertion(file, include, state.parser.printer)],
    },
  ];
}
