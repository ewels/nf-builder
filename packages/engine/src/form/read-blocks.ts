// The Configure forms of the `params` and `output` blocks (F-305, UX-41, LA-26) and the rows the commands take back.
import type {
  OutputBlock,
  OutputDeclRow,
  OutputFormRow,
  OutputsForm,
  ParamFormRow,
  ParamRow,
  ParamsBlock,
  ParamsForm,
  ScriptSourceFile,
  WorkflowDef,
} from "@nf-builder/lang-core";
import { declaredPath } from "../edit/commands/params-outputs";
import { readValueMode, valueSource } from "./value-mode";

const slice = (file: ScriptSourceFile, r: { start: number; end: number }) =>
  file.text.slice(r.start, r.end);

export const paramsBlockOf = (file: ScriptSourceFile): ParamsBlock | null =>
  file.ast?.body.find((i): i is ParamsBlock => i.kind === "ParamsBlock") ??
  null;

export const outputBlockOf = (file: ScriptSourceFile): OutputBlock | null =>
  file.ast?.body.find((i): i is OutputBlock => i.kind === "OutputBlock") ??
  null;

export function paramsForm(
  file: ScriptSourceFile,
  block: ParamsBlock,
): ParamsForm {
  return {
    kind: "params",
    params: block.params.map((p): ParamFormRow => {
      const value =
        p.defaultValue === null
          ? null
          : readValueMode(p.defaultValue, file, false);
      return {
        origin: p.name.name,
        name: p.name.name,
        type: p.type ? slice(file, p.type.range) : "",
        mode: value?.mode ?? "expression",
        value: value?.text ?? null,
      };
    }),
  };
}

export function outputsForm(
  file: ScriptSourceFile,
  block: OutputBlock,
): OutputsForm {
  const entry = file.ast?.body.find(
    (i): i is WorkflowDef => i.kind === "Workflow" && i.name === null,
  );
  return {
    kind: "outputs",
    outputs: block.outputs.map((o): OutputFormRow => {
      const path = declaredPath(file, o);
      const published = entry?.publishers?.items.find(
        (i) => i.name.name === o.name.name,
      );
      return {
        origin: o.name.name,
        name: o.name.name,
        type: o.type ? slice(file, o.type.range) : "",
        path: path ?? "",
        custom: path === null,
        source: published?.value ? slice(file, published.value.range) : null,
      };
    }),
  };
}

/** The rows `UpdateParams` takes for a form: a literal mode is written with its quotes, no default is `null`. */
export function paramRowsOf(form: ParamsForm): ParamRow[] {
  return form.params.map((r) => ({
    origin: r.origin,
    name: r.name,
    type: r.type,
    value:
      r.value === null || (r.mode === "expression" && r.value.trim() === "")
        ? null
        : valueSource(r.mode, r.value),
  }));
}

/** The rows `UpdateOutputs` takes for a form. */
export function outputRowsOf(form: OutputsForm): OutputDeclRow[] {
  return form.outputs.map((r) => ({
    origin: r.origin,
    name: r.name,
    type: r.type === "" ? null : r.type,
    path: r.path,
  }));
}
