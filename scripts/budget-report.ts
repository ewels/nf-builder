// F-702, ADR 0104: one budget report for QA-01 to QA-06. Each job writes its `Measurement` rows to a `budget-*.json` file;
// the CI `budget-report` job merges the artifacts, writes the table and fails when a gated budget is over or has no row.
// QA-01, QA-03 and QA-06 are gated; QA-02, QA-04 and QA-05 are only reported (ADR 0030).
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "./check-common.ts";

export type BudgetId =
  | "QA-01"
  | "QA-02"
  | "QA-03"
  | "QA-04"
  | "QA-05"
  | "QA-06";
export interface Measurement {
  id: BudgetId;
  description: string;
  measured: number;
  limit: number;
  unit: "bytes" | "ms" | "frames";
  gated: boolean;
  within: boolean;
  detail?: string;
}

export const BUDGET_IDS: readonly BudgetId[] = [
  "QA-01",
  "QA-02",
  "QA-03",
  "QA-04",
  "QA-05",
  "QA-06",
];
const GATED_IDS: readonly BudgetId[] = ["QA-01", "QA-03", "QA-06"];

export function writeMeasurements(ms: Measurement[], file: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(ms, null, 2)}\n`);
}

function budgetFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...budgetFiles(path));
    else if (/^budget-.*\.json$/.test(entry.name)) found.push(path);
  }
  return found.sort();
}

/** Every row in the `budget-*.json` files under `dir` (a file holds one row or an array of rows). */
export function mergeMeasurements(dir: string): Measurement[] {
  const rows: Measurement[] = [];
  for (const file of budgetFiles(dir)) {
    const data = JSON.parse(readFileSync(file, "utf8")) as
      | Measurement
      | Measurement[];
    rows.push(...(Array.isArray(data) ? data : [data]));
  }
  return rows;
}

function format(value: number, unit: Measurement["unit"]): string {
  if (unit === "bytes") return `${(value / 1000).toFixed(1)} kB`;
  if (unit === "ms") return `${Math.round(value)} ms`;
  return `${value} frames`;
}

export function budgetMarkdown(ms: Measurement[]): string {
  const lines = [
    "### Performance budgets",
    "",
    "| ID | Budget | Measured | Limit | Gate | Result |",
    "|---|---|---|---|---|---|",
  ];
  const details: string[] = [];
  for (const id of BUDGET_IDS) {
    const rows = ms.filter((m) => m.id === id);
    if (rows.length === 0) {
      lines.push(
        `| ${id} | | not measured | | ${GATED_IDS.includes(id) ? "gated" : "reported"} | ${GATED_IDS.includes(id) ? "missing" : "n/a"} |`,
      );
      continue;
    }
    for (const m of rows) {
      lines.push(
        `| ${m.id} | ${m.description} | ${format(m.measured, m.unit)} | ${format(m.limit, m.unit)} | ${m.gated ? "gated" : "reported"} | ${m.within ? "within" : m.gated ? "over" : "over (not gated)"} |`,
      );
      if (m.detail) details.push(`- ${m.id}: ${m.detail}`);
    }
  }
  return [...lines, "", ...details, ""].join("\n");
}

export function budgetVerdict(ms: Measurement[]): {
  ok: boolean;
  problems: string[];
} {
  const problems: string[] = [];
  for (const id of GATED_IDS) {
    const rows = ms.filter((m) => m.id === id && m.gated);
    if (rows.length === 0)
      problems.push(`${id}: no gated measurement; its job did not report`);
    for (const m of rows)
      if (m.measured > m.limit)
        problems.push(
          `${id}: ${format(m.measured, m.unit)} is over the ${format(m.limit, m.unit)} limit (scripts/budgets.json)`,
        );
  }
  return { ok: problems.length === 0, problems };
}

function main(argv: string[]): number {
  const dir = argv[0];
  if (dir === undefined) {
    console.error("usage: node scripts/budget-report.ts <dir>");
    return 2;
  }
  const ms = mergeMeasurements(resolve(dir));
  const markdown = budgetMarkdown(ms);
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  const verdict = budgetVerdict(ms);
  for (const problem of verdict.problems) {
    if (process.env.GITHUB_ACTIONS) console.log(`::error::${problem}`);
    else console.error(problem);
  }
  return verdict.ok ? 0 : 1;
}

if (isMain(import.meta)) process.exitCode = main(process.argv.slice(2));
