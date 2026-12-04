// Reading a module's meta.yml (FI-20): a port of `fromYaml` in nextflow's ModuleSpecFactory, which takes the v1 form
// (`- name: reads, type: file`) and the old nf-core form (`- reads: {type: file}`; an output or topic written as a map
// drops its keys). Never throws: YAML that doesn't parse, or a root that isn't a map, comes back as a problem.
import type { Range, SpecPointer } from "@nf-builder/lang-core";
import { isMap, parseDocument } from "yaml";
import { positionAt } from "../diagnostics/ranges";
import type { ParsedSpec, SpecParam, SpecProblem, SpecToolRow } from "./types";

const rangeOf = (text: string, start: number, end: number): Range => {
  const s = Math.min(Math.max(start, 0), text.length);
  const e = Math.min(Math.max(end, s), text.length);
  const from = positionAt(text, s);
  const to = positionAt(text, e);
  return {
    start: s,
    end: e,
    line: from.line,
    column: from.column,
    endLine: to.line,
    endColumn: to.column,
  };
};

type Json = unknown;
const isRecord = (v: Json): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: Json): string | null => (typeof v === "string" ? v : null);
const strings = (v: Json): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/**
 * One param: the v1 form is a map with fields (`name` is optional: a tuple output or a file pattern has none); the nf-core
 * form is a single-key map whose value is a map of fields, the key being the name.
 */
function param(value: Json, pointer: SpecPointer): SpecParam | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  const nfCore =
    typeof value.name !== "string" &&
    keys.length === 1 &&
    isRecord(value[keys[0] as string]);
  const fields = nfCore
    ? (value[keys[0] as string] as Record<string, Json>)
    : value;
  const name = nfCore
    ? (keys[0] ?? null)
    : typeof value.name === "string"
      ? value.name
      : null;
  if (
    name === null &&
    !["type", "description", "pattern"].some(
      (k) => typeof fields[k] === "string",
    )
  )
    return null;
  return {
    name,
    type: str(fields.type),
    description: str(fields.description),
    pattern: str(fields.pattern),
    pointer,
    components: null,
  };
}

/** A list of entries: each is a param or a tuple (a nested list of params). */
function entries(list: Json, base: SpecPointer): SpecParam[] {
  if (!Array.isArray(list)) return [];
  const out: SpecParam[] = [];
  list.forEach((item, i) => {
    const pointer = [...base, i];
    if (Array.isArray(item)) {
      const components = item.flatMap((c, j) => {
        const p = param(c, [...pointer, j]);
        return p ? [p] : [];
      });
      out.push({
        name: null,
        type: null,
        description: null,
        pattern: null,
        pointer,
        components,
      });
      return;
    }
    const p = param(item, pointer);
    if (p) out.push(p);
  });
  return out;
}

/** `input` is a list; `output` and `topics` may also be a map of lists, whose keys are dropped. */
function section(value: Json, key: string): SpecParam[] {
  if (Array.isArray(value)) return entries(value, [key]);
  if (isRecord(value))
    return Object.entries(value).flatMap(([k, list]) =>
      entries(list, [key, k]),
    );
  return [];
}

function tools(value: Json): SpecToolRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, i): SpecToolRow[] => {
    if (!isRecord(item)) return [];
    const [name] = Object.keys(item);
    const body = name === undefined ? undefined : item[name];
    if (name === undefined || !isRecord(body)) return [];
    const fields: Record<string, string | readonly string[]> = {};
    for (const [k, v] of Object.entries(body)) {
      if (typeof v === "string") fields[k] = v;
      else if (Array.isArray(v) && v.every((x) => typeof x === "string"))
        fields[k] = v as string[];
    }
    return [{ name, pointer: ["tools", i, name], fields }];
  });
}

export function readModuleSpec(text: string): ParsedSpec | SpecProblem {
  try {
    const doc = parseDocument(text, { prettyErrors: false });
    const error = doc.errors[0];
    if (error) {
      const [start, end] = error.pos;
      return {
        problem: {
          message: error.message.split("\n")[0] ?? error.message,
          range: rangeOf(text, start, end),
        },
      };
    }
    const contents = doc.contents;
    if (contents !== null && !isMap(contents)) {
      const [start, end] = (contents as { range?: [number, number, number] })
        .range ?? [0, 0, 0];
      return {
        problem: {
          message: "meta.yml must be a map of keys at the top level",
          range: rangeOf(text, start, end),
        },
      };
    }
    const root: Json = doc.toJS({ maxAliasCount: 100 }) ?? {};
    const r = isRecord(root) ? root : {};
    return {
      kind: r.kind === "Process" || r.kind === "Workflow" ? r.kind : null,
      name: str(r.name),
      description: str(r.description),
      keywords: strings(r.keywords),
      authors: strings(r.authors),
      maintainers: strings(r.maintainers),
      tools: tools(r.tools),
      inputs: section(r.input, "input"),
      outputs: section(r.output, "output"),
      topics: section(r.topics, "topics"),
    };
  } catch (error) {
    return {
      problem: {
        message: (error as Error).message.split("\n")[0] ?? "Invalid YAML",
        range: rangeOf(text, 0, 0),
      },
    };
  }
}
