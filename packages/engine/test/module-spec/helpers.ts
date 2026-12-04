import { readFileSync } from "node:fs";
import type { ScriptSourceFile } from "@nf-builder/lang-core";
import { createEditState } from "../../src/edit/apply";
import { readModuleSpec } from "../../src/module-spec/read";
import type { ParsedSpec, SpecParam } from "../../src/module-spec/types";
import { version } from "../edit/helpers";

const ORACLE = new URL("../../../../tools/oracle/cases/", import.meta.url);
export const oracle = (path: string): string =>
  readFileSync(new URL(path, ORACLE), "utf8");
export const fixture = (path: string): string =>
  readFileSync(new URL(`fixtures/${path}`, import.meta.url), "utf8");

export async function load(text: string) {
  const state = await createEditState(version, [{ path: "main.nf", text }]);
  const file = state.model.file("main.nf")?.source as ScriptSourceFile;
  return { file, catalogue: state.catalogue };
}

export function parsedSpec(text: string): ParsedSpec {
  const result = readModuleSpec(text);
  if ("problem" in result) throw new Error(result.problem.message);
  return result;
}

export interface Plain {
  name: string | null;
  type: string | null;
  description: string | null;
  pattern: string | null;
  components: Plain[] | null;
}

const placeholder = (v: string | null): string | null =>
  v !== null && v.startsWith("TODO: Add") ? null : v;

/** An entry without its pointer, `TODO: Add ...` placeholders as null: what module spec's sections say. */
export const plain = (p: SpecParam): Plain => ({
  name: p.name,
  type: placeholder(p.type),
  description: placeholder(p.description),
  pattern: p.pattern,
  components: p.components?.map(plain) ?? null,
});
