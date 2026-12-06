// The command that applies a form (F-305, AR-21): what the popup sends through the canvas store, one per address. A
// declaration's rename is a separate command of the same group.
import type {
  DeclarationForm,
  EditCommand,
  FormAddress,
} from "@nf-builder/lang-core";
import { outputRowsOf, paramRowsOf } from "./read-blocks";

/** The command that writes `form` at `at`; null when the form doesn't belong to the address. */
export function formCommand(
  at: FormAddress,
  form: DeclarationForm,
): EditCommand | null {
  if (at.kind === "include")
    return form.kind === "include"
      ? { kind: "updateInclude", path: at.path, index: at.index, form }
      : null;
  if (at.kind === "declaration")
    return { kind: "updateDeclaration", path: at.path, name: at.name, form };
  if (at.kind === "params" && form.kind === "params")
    return { kind: "updateParams", path: at.path, params: paramRowsOf(form) };
  if (at.kind === "outputs" && form.kind === "outputs")
    return {
      kind: "updateOutputs",
      path: at.path,
      outputs: outputRowsOf(form),
    };
  if (
    at.kind === "statement" &&
    (form.kind === "chain" || form.kind === "factory")
  )
    return { kind: "updateStatement", target: at.target, node: at.node, form };
  return null;
}

/** The word the labels and titles use for a declaration's form: "Edit record Sample". Any process form is a process. */
export const declarationNoun = (
  kind: DeclarationForm["kind"],
): "process" | "workflow" | "record" | "function" =>
  kind === "workflow" || kind === "record" || kind === "function"
    ? kind
    : "process";

/** The popup's title and the label of its undo step: "Edit process GREET", "Edit params", "Edit operator chain". */
export function formTitle(
  at: FormAddress,
  kind: DeclarationForm["kind"],
): string {
  if (at.kind === "params") return "Edit params";
  if (at.kind === "outputs") return "Edit outputs";
  if (at.kind === "statement")
    return kind === "factory" ? "Edit channel factory" : "Edit operator chain";
  if (at.kind === "include") return "Edit include";
  if (at.kind !== "declaration") return "Edit";
  return `Edit ${declarationNoun(kind)} ${at.name}`;
}

type HeadingTone =
  | "process"
  | "workflow"
  | "param"
  | "factory"
  | "operator"
  | "output"
  | "code";

const HEADINGS: Record<
  DeclarationForm["kind"],
  { kindWord: string; letter: string; tone: HeadingTone }
> = {
  typedProcess: { kindWord: "typed process", letter: "P", tone: "process" },
  legacyProcess: { kindWord: "legacy process", letter: "P", tone: "process" },
  workflow: { kindWord: "workflow", letter: "W", tone: "workflow" },
  params: { kindWord: "params block", letter: "p", tone: "param" },
  outputs: { kindWord: "output block", letter: "o", tone: "output" },
  factory: { kindWord: "channel factory", letter: "F", tone: "factory" },
  chain: { kindWord: "operator chain", letter: "O", tone: "operator" },
  record: { kindWord: "record", letter: "R", tone: "code" },
  function: { kindWord: "function", letter: "f", tone: "code" },
  include: { kindWord: "include", letter: "I", tone: "workflow" },
};

/** What the popup's head shows (F-711, UX-40): the kind tile's letter and tone, the name, the file path and the kind in words. */
export function formHeading(
  at: FormAddress,
  kind: DeclarationForm["kind"],
): {
  name: string;
  path: string;
  kindWord: string;
  letter: string;
  tone: HeadingTone;
} {
  const name =
    at.kind === "declaration"
      ? at.name
      : at.kind === "outputs"
        ? "outputs"
        : at.kind === "statement"
          ? kind === "factory"
            ? "channel factory"
            : "operator chain"
          : at.kind;
  const path = at.kind === "statement" ? at.target.path : at.path;
  return { name, path, ...HEADINGS[kind] };
}
