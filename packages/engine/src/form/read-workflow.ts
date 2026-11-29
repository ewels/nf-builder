// Reading a named workflow into the Configure form (F-316, UX-41, UX-46, LA-22): takes and emits with their types and
// the descriptions of the doc comment's `@param` and `@return` tags.
import type {
  EmitRow,
  ScriptSourceFile,
  TakeRow,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import { parseDocComment } from "@nf-builder/lang-core";
import { docComment } from "./read-process";

const slice = (
  file: ScriptSourceFile,
  node: { range: { start: number; end: number } },
): string => file.text.slice(node.range.start, node.range.end);

export function workflowForm(
  file: ScriptSourceFile,
  def: WorkflowDef,
): WorkflowForm {
  const doc = parseDocComment(docComment(def)?.text ?? "");
  const takeItems = def.takes?.items ?? [];
  const emitItems = def.emits?.items ?? [];
  const takes = takeItems.map(
    (take, origin): TakeRow => ({
      origin,
      name: take.name.name,
      type: take.type ? slice(file, take.type) : "",
      description:
        doc.params.find((e) => e.name === take.name.name)?.text ?? "",
    }),
  );
  const named = new Set<string>();
  const emits = emitItems.map((item, origin): EmitRow => {
    if (item.kind !== "NamedOutput")
      return { origin, kind: "code", text: slice(file, item) };
    named.add(item.name.name);
    return {
      origin,
      kind: "named",
      name: item.name.name,
      type: item.type ? slice(file, item.type) : "",
      value: item.value ? slice(file, item.value) : item.name.name,
      description:
        doc.returns.find((e) => e.name === item.name.name)?.text ?? "",
    };
  });
  const owned = new Set(takeItems.map((t) => t.name.name));
  return {
    kind: "workflow",
    name: def.name?.name ?? "",
    description: doc.description,
    docKept: [
      ...doc.params.filter((e) => e.name !== null && !owned.has(e.name)),
      ...doc.returns.filter((e) => e.name === null || !named.has(e.name)),
    ]
      .map((e) => e.lines.join("\n"))
      .concat(doc.other),
    typed: def.typed,
    takes,
    emits,
  };
}
