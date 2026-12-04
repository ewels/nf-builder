// The meta.yml commands (F-604, FI-20, FI-21). `updateModuleSpec` regenerates `input`, `output` and `topics` from the
// sibling main.nf and leaves every other byte; `setModuleSpecField` (FI-20) edits one form field.
import type {
  ScriptSourceFile,
  TextEdit,
  TextPatch,
  UpdateModuleSpec,
} from "@nf-builder/lang-core";
import { parseDocument } from "yaml";
import { applyTextEdits } from "../../diagnostics/text-edits";
import { registryFoldersOf } from "../../files/registry";
import {
  type GeneratedSpec,
  specFromScript,
} from "../../module-spec/from-script";
import { mergeParams } from "../../module-spec/merge";
import { printSections, sectionEdits } from "../../module-spec/print";
import { readModuleSpec } from "../../module-spec/read";
import { siblingScript } from "../../module-spec/sibling";
import type { EditState } from "../apply";
import { diffText } from "../patches";
import { EditRefusal } from "../refusal";

/** The spec `main.nf` generates for the meta.yml at `path`, or why Update from process isn't available (and the refusal code for it). */
export function updateSource(
  state: EditState,
  path: string,
):
  | { readonly generated: GeneratedSpec }
  | {
      readonly code: "registry-read-only" | "invalid";
      readonly reason: string;
    } {
  const folder = registryFoldersOf(state.model).find((f) =>
    path.startsWith(`${f.path}/`),
  );
  if (folder)
    return {
      code: "registry-read-only",
      reason: `${path} is inside the registry module ${folder.module}, so it is read-only. Make a local copy to edit it.`,
    };
  const script = state.model.file(siblingScript(path));
  if (!script || script.source.language !== "nextflow")
    return {
      code: "invalid",
      reason: `There is no ${siblingScript(path)} next to this meta.yml to read.`,
    };
  const generated = specFromScript(
    script.source as ScriptSourceFile,
    state.catalogue,
  );
  return "reason" in generated
    ? { code: "invalid", reason: generated.reason }
    : { generated };
}

/** The meta.yml's new text and the definition it was read from; throws the refusal when the update can't be done. */
export function planModuleSpecUpdate(
  state: EditState,
  path: string,
): { after: string; before: string; definition: string } {
  const file = state.model.file(path);
  if (!file)
    throw new EditRefusal("not-found", `There is no file ${path}.`, path);
  const source = updateSource(state, path);
  if ("reason" in source)
    throw new EditRefusal(source.code, source.reason, path);
  const { generated } = source;
  const before = file.source.text;
  const old = readModuleSpec(before);
  if ("problem" in old)
    throw new EditRefusal(
      "invalid",
      `${path} isn't valid YAML (${old.problem.message}). Fix it in the Code tab first.`,
      path,
    );
  const merged = {
    input: mergeParams(generated.inputs, old.inputs),
    output: mergeParams(generated.outputs, old.outputs),
    topics: mergeParams(generated.topics, old.topics),
  };
  const doc = parseDocument(before);
  const edits = sectionEdits(before, printSections(merged, doc)).filter(
    (e) => before.slice(e.start, e.end) !== e.text,
  );
  return {
    before,
    after: applyTextEdits(before, edits),
    definition: generated.name,
  };
}

export function updateModuleSpec(
  state: EditState,
  command: UpdateModuleSpec,
): TextPatch[] {
  const { before, after } = planModuleSpecUpdate(state, command.path);
  if (before === after) return [];
  const edits = diffEdit(before, after);
  return [{ kind: "edit", path: command.path, edits: [edits] }];
}

const diffEdit = (before: string, after: string): TextEdit =>
  diffText(before, after) as TextEdit;
