// The module spec check (F-604, FI-21): what `nextflow module spec -dry-run` prints for a module must have the same
// input, output and topics sections as the expected file. The other keys (header, name, description, ...) are not compared.
import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";
import { MODULE_SPEC_SECTIONS, type ModuleSpecSpec } from "./cases.ts";
import type { Evaluation } from "./check.ts";
import type { ExecResult } from "./nextflow.ts";

const sectionsOf = (text: string): Record<string, unknown> | string => {
  try {
    const root: unknown = parse(text);
    if (typeof root !== "object" || root === null || Array.isArray(root)) {
      return "is not a YAML map";
    }
    return root as Record<string, unknown>;
  } catch (error) {
    return `does not parse: ${(error as Error).message.split("\n")[0]}`;
  }
};

/**
 * Matched when the command succeeded and, for each of input, output and topics, the printed section deep-equals the
 * expected one (absent equals absent). A section listed in spec.known must differ; one that doesn't is itself a problem.
 */
export function evaluateModuleSpec(
  spec: ModuleSpecSpec,
  expectedText: string,
  result: ExecResult,
): Evaluation {
  const problems: string[] = [];
  if (result.status !== 0) {
    problems.push(
      `expected ok, got error (exit ${result.status ?? result.signal})`,
    );
  } else {
    const actual = sectionsOf(result.stdout);
    const expected = sectionsOf(expectedText);
    if (typeof actual === "string") problems.push(`output ${actual}`);
    else if (typeof expected === "string") {
      problems.push(`expected file ${expected}`);
    } else {
      for (const section of MODULE_SPEC_SECTIONS) {
        const same = isDeepStrictEqual(actual[section], expected[section]);
        const known = spec.known.includes(section);
        if (!same && !known) {
          problems.push(
            `section ${section} differs: expected ${JSON.stringify(expected[section])}, got ${JSON.stringify(actual[section])}`,
          );
        } else if (same && known) {
          problems.push(
            `section ${section} is listed in known but matches; remove it`,
          );
        }
      }
    }
  }
  return {
    actual: result.status === 0 ? "ok" : "error",
    matched: problems.length === 0,
    problems,
    errors: [],
    warnings: [],
  };
}
