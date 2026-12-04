// Where a top-level name is used in a script (F-323): shared by renaming a declaration and changing an include's alias.
import {
  type AstNode,
  childNodes,
  type ScriptSourceFile,
  type TextEdit,
} from "@nf-builder/lang-core";
import { introduced } from "./commands/update-common";

/** Where `name` is used as a bare reference: implicit-receiver calls, variables (not where a parameter or local shadows it) and the start of type names. */
export function referenceEdits(
  file: ScriptSourceFile,
  name: string,
  newName: string,
): TextEdit[] {
  const edits: TextEdit[] = [];
  const at = (start: number, length: number) =>
    edits.push({ start, end: start + length, text: newName });
  // a variable is left alone where a parameter, input or local of the same name shadows it
  const visit = (node: AstNode, shadowed: boolean): void => {
    const n = node as unknown as Record<string, unknown>;
    const hidden = shadowed || introduced(node).includes(name);
    if (node.kind === "MethodCall" && n.receiver === null) {
      const method = n.method as AstNode & { name?: string };
      if (method.kind === "Identifier" && method.name === name)
        at(method.range.start, name.length);
    } else if (node.kind === "Variable" && n.name === name && !hidden) {
      at(node.range.start, name.length);
    } else if (node.kind === "TypeRef") {
      const written = n.name as string;
      if (written === name || written.startsWith(`${name}.`))
        at(node.range.start, name.length);
    }
    for (const child of childNodes(node)) visit(child, hidden);
  };
  for (const item of file.ast?.body ?? [])
    if (item.kind !== "Unparsed") visit(item as AstNode, false);
  return edits;
}
