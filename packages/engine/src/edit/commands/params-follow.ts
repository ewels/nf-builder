// What a param rename drags along besides the script reads (F-602, FI-11, ADR 0084): the schema entry and its
// `required` mention, and, in the root nextflow.config and the configs it includes, `params.old` reads, `params.old = ...`
// assignments and `params { old = ... }` entries. Registry folders and dynamic includes are left alone.
import {
  type AstNode,
  type ConfigAst,
  type ConfigName,
  type ConfigStatement,
  type PropertyExpr,
  type TextEdit,
  walk,
} from "@nf-builder/lang-core";
import { SCHEMA_PATH } from "../../diagnostics/schema";
import { registryFoldersOf } from "../../files/registry";
import { outermostRegistryFolder } from "../../problems/sections";
import { readSchema } from "../../schema/document";
import type { EditState } from "../apply";

const ROOT_CONFIG = "nextflow.config";

/** The root nextflow.config and the config files its static `includeConfig`s reach, minus registry folders. */
export function pipelineConfigs(state: EditState): string[] {
  const { model } = state;
  const registry = registryFoldersOf(model);
  const out: string[] = [];
  const seen = new Set<string>();
  const queue = [ROOT_CONFIG];
  while (queue.length > 0) {
    const path = queue.shift() as string;
    if (seen.has(path)) continue;
    seen.add(path);
    const file = model.file(path);
    if (
      file === undefined ||
      file.source.language !== "config" ||
      outermostRegistryFolder(path, registry) !== null
    )
      continue;
    out.push(path);
    for (const include of file.includes)
      if (include.kind === "config" && include.target.kind === "file")
        queue.push(include.target.path);
  }
  return out;
}

export const isParamsRead = (node: AstNode): node is PropertyExpr =>
  node.kind === "Property" &&
  (node as PropertyExpr).object.kind === "Variable" &&
  ((node as PropertyExpr).object as unknown as { name: string }).name ===
    "params" &&
  (node as PropertyExpr).property.kind === "Identifier";

function configEdits(
  ast: ConfigAst,
  renames: ReadonlyMap<string, string>,
): TextEdit[] {
  const edits: TextEdit[] = [];
  const rename = (name: ConfigName) => {
    const to = renames.get(name.name);
    if (to !== undefined)
      edits.push({
        ...name.range,
        text: name.form === "string" ? `'${to}'` : to,
      });
  };
  const reads = (node: AstNode) =>
    walk(node, (n) => {
      if (isParamsRead(n)) {
        const to = renames.get(
          (n.property as unknown as { name: string }).name,
        );
        if (to !== undefined) edits.push({ ...n.property.range, text: to });
      }
      return undefined;
    });
  const visit = (statements: readonly AstNode[], inParams: boolean): void => {
    for (const s of statements as readonly ConfigStatement[]) {
      switch (s.kind) {
        case "ConfigAssign": {
          const [first, second] = s.path;
          if (inParams && first) rename(first);
          else if (first?.name === "params" && second) rename(second);
          reads(s.value);
          break;
        }
        case "ConfigBlock":
          if (inParams) rename(s.name);
          visit(s.statements, inParams || s.name.name === "params");
          break;
        case "ConfigSelector":
          visit(s.statements, false);
          break;
        default:
          break;
      }
    }
  };
  visit(ast.statements as readonly AstNode[], false);
  return edits;
}

/** The edits (with their paths) that make the schema and the configs follow `renames` (old name to new name). */
export function followParamRenames(
  state: EditState,
  renames: ReadonlyMap<string, string>,
  options: { readonly schema?: boolean } = {},
): { path: string; edit: TextEdit }[] {
  if (renames.size === 0) return [];
  const out: { path: string; edit: TextEdit }[] = [];
  const schemaFile = state.model.file(SCHEMA_PATH)?.source;
  if (options.schema !== false && schemaFile?.language === "json") {
    const doc = readSchema(schemaFile.text);
    if (doc.status === "ok" && doc.root !== null) {
      const taken = new Set(doc.params.map((p) => p.name));
      const usable = new Map(
        [...renames].filter(([from, to]) => taken.has(from) && !taken.has(to)),
      );
      for (const loc of doc.params) {
        const to = usable.get(loc.name);
        if (to !== undefined)
          out.push({
            path: SCHEMA_PATH,
            edit: { ...loc.member.keyRange, text: JSON.stringify(to) },
          });
      }
      const owners = [doc.root, ...doc.groups.map((g) => g.object)];
      for (const owner of owners) {
        const required = owner.members.find((m) => m.key === "required")?.value;
        if (required?.kind !== "array") continue;
        for (const item of required.items)
          if (item.kind === "scalar" && typeof item.value === "string") {
            const to = usable.get(item.value);
            if (to !== undefined)
              out.push({
                path: SCHEMA_PATH,
                edit: { ...item.range, text: JSON.stringify(to) },
              });
          }
      }
    }
  }
  for (const path of pipelineConfigs(state)) {
    const source = state.model.file(path)?.source;
    if (source?.language !== "config" || source.ast === null) continue;
    for (const edit of configEdits(source.ast, renames))
      out.push({ path, edit });
  }
  return out;
}
