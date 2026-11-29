// The `params.<name>` reads in a project's scripts (F-305, LA-26): what renaming or removing a param has to follow or refuse.
import {
  type AstNode,
  type Declaration,
  type PropertyExpr,
  type ScriptSourceFile,
  type TextEdit,
  walk,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { replaceNode } from "../nodes";
import { reprintDeclaration } from "../splice";

interface ParamRead {
  readonly path: string;
  readonly file: ScriptSourceFile;
  readonly item: Declaration;
  readonly node: PropertyExpr;
  readonly name: string;
}

/** Every `params.<name>` read under a declaration of a script of the project, in file order. */
export function paramReads(state: EditState): ParamRead[] {
  const found: ParamRead[] = [];
  for (const path of state.model.paths()) {
    const file = state.model.file(path)?.source;
    if (file?.language !== "nextflow" || file.ast === null) continue;
    for (const item of file.ast.body) {
      if (item.kind === "Unparsed" || item.kind === "ParamsBlock") continue;
      walk(item as AstNode, (n) => {
        if (
          n.kind === "Property" &&
          (n as PropertyExpr).object.kind === "Variable" &&
          ((n as PropertyExpr).object as unknown as { name: string }).name ===
            "params" &&
          (n as PropertyExpr).property.kind === "Identifier"
        ) {
          const node = n as PropertyExpr;
          found.push({
            path,
            file,
            item: item as Declaration,
            node,
            name: (node.property as unknown as { name: string }).name,
          });
        }
        return undefined;
      });
    }
  }
  return found;
}

/** The edits that rename each read of a key of `renames` (old name to new name), one reprint per declaration that reads one. */
export function renameParamReads(
  state: EditState,
  renames: ReadonlyMap<string, string>,
): { path: string; edit: TextEdit }[] {
  const byItem = new Map<Declaration, ParamRead[]>();
  for (const read of paramReads(state)) {
    if (!renames.has(read.name)) continue;
    byItem.set(read.item, [...(byItem.get(read.item) ?? []), read]);
  }
  const out: { path: string; edit: TextEdit }[] = [];
  for (const [item, reads] of byItem) {
    const first = reads[0] as ParamRead;
    let updated: AstNode = item;
    for (const read of reads) {
      const to = renames.get(read.name) as string;
      updated = replaceNode(updated, read.node, {
        ...read.node,
        property: { ...read.node.property, name: to },
      } as PropertyExpr);
    }
    out.push({
      path: first.path,
      edit: reprintDeclaration(
        first.file,
        item,
        updated as Declaration,
        state.parser.printer,
      ),
    });
  }
  return out;
}
