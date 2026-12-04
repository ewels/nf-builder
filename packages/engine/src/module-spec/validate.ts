// Diagnostics for a meta.yml (ADR 0059, F-604): a YAML syntax error, counts that disagree with the script (the wording of
// `nextflow module validate`) and placeholder descriptions and types. The schema's `required` keys and type enum are not
// checked: the nf-core meta.yml files use `eval` and the old map form, and every one of them would be flagged.
import type {
  Diagnostic,
  Range,
  ScriptCatalogue,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { isMap, isScalar, parseDocument } from "yaml";
import { positionAt } from "../diagnostics/ranges";
import { specFromScript } from "./from-script";
import { readModuleSpec } from "./read";
import type { SpecParam } from "./types";

const rangeOf = (text: string, start: number, end: number): Range => {
  const from = positionAt(text, start);
  const to = positionAt(text, Math.max(start, end));
  return {
    start,
    end: Math.max(start, end),
    line: from.line,
    column: from.column,
    endLine: to.line,
    endColumn: to.column,
  };
};

const PLACEHOLDER = "TODO: Add";

export function moduleSpecDiagnostics(
  path: string,
  text: string,
  script: ScriptSourceFile | null,
  catalogue: ScriptCatalogue,
): Diagnostic[] {
  const read = readModuleSpec(text);
  if ("problem" in read)
    return [
      {
        path,
        range: read.problem.range,
        severity: "error",
        message: read.problem.message,
        code: "module-spec-yaml",
      },
    ];
  const out: Diagnostic[] = [];
  const doc = parseDocument(text);
  const rangeAt = (pointer: readonly (string | number)[]): Range => {
    const node = doc.getIn(pointer, true) as {
      range?: [number, number, number];
    } | null;
    const r = node?.range;
    return r ? rangeOf(text, r[0], r[1]) : rangeOf(text, 0, 0);
  };
  const keyRange = (key: string): Range => {
    const root = doc.contents;
    if (isMap(root))
      for (const pair of root.items)
        if (isScalar(pair.key) && pair.key.value === key) {
          const r = (pair.key as { range?: [number, number, number] }).range;
          if (r) return rangeOf(text, r[0], r[1]);
        }
    return rangeOf(text, 0, 0);
  };

  if (script !== null) {
    const gen = specFromScript(script, catalogue);
    if (!("reason" in gen)) {
      const workflow = gen.kind === "Workflow";
      const counts: [string, string, number, number][] = [
        [
          "input",
          workflow
            ? `Module spec has ${read.inputs.length} inputs but workflow declares ${gen.inputs.length} take(s)`
            : `Module spec has ${read.inputs.length} inputs but module declares ${gen.inputs.length} inputs`,
          read.inputs.length,
          gen.inputs.length,
        ],
        [
          "output",
          `Module spec has ${read.outputs.length} outputs but module declares ${gen.outputs.length} outputs`,
          read.outputs.length,
          gen.outputs.length,
        ],
        [
          "topics",
          `Module spec has ${read.topics.length} topic emissions but module has ${gen.topics.length} topic emissions`,
          read.topics.length,
          gen.topics.length,
        ],
      ];
      for (const [key, message, have, want] of counts)
        if (have !== want)
          out.push({
            path,
            range: keyRange(key),
            severity: "warning",
            message,
            code: "module-spec-count",
          });
    }
  }

  const check = (section: string, list: readonly SpecParam[]): void => {
    list.forEach((p, i) => {
      const visit = (q: SpecParam): void => {
        if (q.components !== null) {
          q.components.forEach(visit);
          return;
        }
        const label = `${section}[${i}] (${q.name ?? "unnamed"})`;
        if (q.description?.startsWith(PLACEHOLDER))
          out.push({
            path,
            range: rangeAt(q.pointer),
            severity: "warning",
            message: `Placeholder description for ${label}`,
            code: "module-spec-placeholder",
          });
        if (q.type?.startsWith(PLACEHOLDER))
          out.push({
            path,
            range: rangeAt(q.pointer),
            severity: "warning",
            message: `Placeholder type for ${label}`,
            code: "module-spec-placeholder",
          });
      };
      visit(p);
    });
  };
  check("input", read.inputs);
  check("output", read.outputs);
  check("topics", read.topics);
  return out;
}
