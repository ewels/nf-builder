// The text of the legacy process rows that changed, as one synthetic script the pack parses (F-306, UX-41, UX-44), as
// `write-rows.ts` does for a typed process: unchanged rows keep their original nodes, and each line is mapped back to the
// field it came from.
import type {
  DirectiveRow,
  FormField,
  FormSection,
  LegacyInputRow,
  LegacyOutputRow,
  LegacyProcessForm,
  QualifiedItem,
} from "@nf-builder/lang-core";
import { valueSource } from "./value-mode";
import { FORM_PROCESS } from "./write-rows";

type Rows = {
  readonly directives: readonly DirectiveRow[];
  readonly inputs: readonly LegacyInputRow[];
  readonly outputs: readonly LegacyOutputRow[];
};
type ListSection = keyof Rows;

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A row without its description: that lives in the doc comment, so editing it doesn't change the row's code (ADR 0072). */
const code = (row: unknown): unknown => {
  if (typeof row !== "object" || row === null) return row;
  const { description: _description, ...rest } = row as Record<string, unknown>;
  return rest;
};

/** Which rows of each list changed against the original form, by row index; and whether the script and stub did. */
export interface LegacyRowChanges {
  readonly rows: Readonly<Record<ListSection, readonly boolean[]>>;
  readonly script: boolean;
  readonly stub: boolean;
}

export function legacyRowChanges(
  original: LegacyProcessForm,
  form: LegacyProcessForm,
): LegacyRowChanges {
  const sections: ListSection[] = ["directives", "inputs", "outputs"];
  const rows = Object.fromEntries(
    sections.map((section) => [
      section,
      (
        form[section] as readonly { origin: number | null; kind?: string }[]
      ).map((row) => {
        if (row.origin === null) return true;
        // a code row is kept as written whatever the form says
        if (row.kind === "code") return false;
        const before = (
          original[section] as readonly { origin: number | null }[]
        ).find((r) => r.origin === row.origin);
        return !same(code(row), code(before));
      }),
    ]),
  ) as unknown as LegacyRowChanges["rows"];
  return {
    rows,
    script: !same(form.script, original.script),
    stub: !same(form.stub, original.stub),
  };
}

const indent = (text: string): string =>
  text
    .split("\n")
    .map((l) => (l === "" ? l : `    ${l}`))
    .join("\n");

/** `val(meta)`, `path(reads, stageAs: 'r*')`; a bare `stdin` when it has no arguments. */
const componentText = (c: QualifiedItem): string => {
  const args = [c.arg, c.options].filter((a) => a.trim() !== "");
  return args.length === 0 ? c.qualifier : `${c.qualifier}(${args.join(", ")})`;
};

/** An `input:` or `output:` line: `path x, stageAs: 'y'`, `tuple val(a), path(b), emit: c`. */
function lineText(
  row: Extract<LegacyInputRow | LegacyOutputRow, { kind: "qualified" }>,
): string {
  const args =
    row.qualifier === "tuple" ? row.components.map(componentText) : [row.arg];
  args.push(row.options);
  if ("emit" in row) {
    if (row.emit !== "") args.push(`emit: ${row.emit}`);
    if (row.optional) args.push("optional: true");
    if (row.topic !== "") args.push(`topic: ${row.topic}`);
  }
  const list = args.filter((a) => a.trim() !== "");
  return list.length === 0
    ? row.qualifier
    : `${row.qualifier} ${list.join(", ")}`;
}

const rowText = {
  directives: (r: DirectiveRow) =>
    r.kind === "named" ? `${r.name} ${valueSource(r.mode, r.args)}` : r.text,
  inputs: (r: LegacyInputRow) =>
    r.kind === "qualified" ? lineText(r) : r.text,
  outputs: (r: LegacyOutputRow) =>
    r.kind === "qualified" ? lineText(r) : r.text,
} as const;

/**
 * The synthetic script holding the changed rows, after the file's feature `prefix`, and the field each of its lines came
 * from (1-based line numbers). Sections without a changed row are left out; the script section is always present, as a
 * placeholder when unchanged.
 */
export function legacyFormSource(
  form: LegacyProcessForm,
  changes: LegacyRowChanges,
  prefix: string,
): { text: string; lines: Map<number, FormField> } {
  const out: string[] = prefix === "" ? [] : [prefix, ""];
  out.push(`process ${FORM_PROCESS} {`);
  const lines = new Map<number, FormField>();
  const add = (text: string, field: FormField | null) => {
    for (const line of text.split("\n")) {
      out.push(line);
      if (field) lines.set(out.length, field);
    }
  };
  const list = <S extends ListSection>(
    section: S,
    label: string | null,
  ): void => {
    const picked = (form[section] as readonly unknown[])
      .map((row, index) => ({ row, index }))
      .filter(({ index }) => changes.rows[section][index]);
    if (picked.length === 0) return;
    if (label) add(`    ${label}`, null);
    for (const { row, index } of picked)
      add(indent((rowText[section] as (r: unknown) => string)(row)), {
        section: section as FormSection,
        row: index,
        part: null,
      });
    if (label) add("", null);
  };
  list("directives", null);
  if (changes.rows.directives.some(Boolean)) add("", null);
  list("inputs", "input:");
  list("outputs", "output:");
  add(`    ${form.script.label}:`, null);
  add(
    changes.script ? indent(form.script.text) : "    ''",
    changes.script ? { section: "script", row: null, part: "text" } : null,
  );
  if (changes.stub && form.stub !== null) {
    add("", null);
    add("    stub:", null);
    add(indent(form.stub), { section: "stub", row: null, part: "text" });
  }
  out.push("}", "");
  return { text: out.join("\n"), lines };
}
