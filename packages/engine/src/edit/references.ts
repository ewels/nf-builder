// Where a top-level name is used in a script (F-323): shared by renaming a declaration and changing an include's alias.
import {
  type AstNode,
  type ScriptSourceFile,
  type TextEdit,
  walk,
} from "@nf-builder/lang-core";

/** Where `name` is used as a bare reference: implicit-receiver calls, variables and the start of type names. */
export function referenceEdits(
  file: ScriptSourceFile,
  name: string,
  newName: string,
): TextEdit[] {
  const edits: TextEdit[] = [];
  const at = (start: number, length: number) =>
    edits.push({ start, end: start + length, text: newName });
  for (const item of file.ast?.body ?? []) {
    if (item.kind === "Unparsed") continue;
    walk(item as AstNode, (node) => {
      const n = node as unknown as Record<string, unknown>;
      if (node.kind === "MethodCall" && n.receiver === null) {
        const method = n.method as AstNode & { name?: string };
        if (method.kind === "Identifier" && method.name === name)
          at(method.range.start, name.length);
      } else if (node.kind === "Variable" && n.name === name) {
        at(node.range.start, name.length);
      } else if (node.kind === "TypeRef") {
        const written = n.name as string;
        if (written === name || written.startsWith(`${name}.`))
          at(node.range.start, name.length);
      }
      return undefined;
    });
  }
  return edits;
}
