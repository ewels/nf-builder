// The benchmark report (F-113, F-702): measurements from e2e/bench/*.bench.ts against the time budgets in
// scripts/budgets.json, as `Measurement` rows for the budget report (ADR 0104). QA-03 (the median of the cold opens) is
// gated by the CI budget-report job; QA-02, QA-04 and QA-05 are only reported (ADR 0030). Nothing here fails on a breach.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Measurement, writeMeasurements } from "./budget-report.ts";
import { type Budget, readBudget } from "./check-bundle-budget.ts";
import { REPO_ROOT } from "./check-common.ts";

const REPORTS_DIR = join(REPO_ROOT, ".cache/reports");

type TimeId = "QA-02" | "QA-03" | "QA-04" | "QA-05";
export const readTimeBudget = (id: TimeId): Budget<"maxMs"> =>
  readBudget(id, undefined, "maxMs");

/** QA-03 warns above this share of its limit (ADR 0104). */
const WARN_SHARE = 0.8;

/** The middle value (the mean of the two middle values for an even count). */
export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error("median of no values");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** A time row from budgets.json: QA-03 is gated, QA-02 and QA-04 are reported. */
export function timeMeasurement(
  id: "QA-02" | "QA-03" | "QA-04",
  measured: number,
  detail?: string,
): Measurement {
  const { description, maxMs } = readTimeBudget(id);
  const m: Measurement = {
    id,
    description,
    measured,
    limit: maxMs,
    unit: "ms",
    gated: id === "QA-03",
    within: measured <= maxMs,
  };
  if (detail !== undefined) m.detail = detail;
  return m;
}

/** QA-05: the number of frames longer than the budget's maxMs; the limit is no such frame. Reported. */
export function framesMeasurement(
  longFrames: number,
  detail?: string,
): Measurement {
  const { description } = readTimeBudget("QA-05");
  const m: Measurement = {
    id: "QA-05",
    description,
    measured: longFrames,
    limit: 0,
    unit: "frames",
    gated: false,
    within: longFrames <= 0,
  };
  if (detail !== undefined) m.detail = detail;
  return m;
}

/** Writes one row as `budget-<id>.json` in `dir`, where the CI budget-report job finds it. */
export function writeBudgetMeasurement(
  m: Measurement,
  dir: string = REPORTS_DIR,
): void {
  writeMeasurements([m], join(dir, `budget-${m.id}.json`));
}

/** Nearest rank: the smallest value with at least p% of the values at or below it. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) throw new Error("percentile of no values");
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] as number;
}

export interface BenchResult {
  browser: string;
  cpuThrottle: number;
  open: {
    files: number;
    /** The median of `coldRunsMs`: the QA-03 value. */
    coldMs: number;
    /** One cold open per fresh page (ADR 0104). */
    coldRunsMs: number[];
    warmMs: number;
    progressEvents: number;
    maxProgressGapMs: number;
    maxFrameGapMs: number;
  };
  edits: readonly { kind: string; ms: number }[];
}

export interface EditStats {
  count: number;
  p50: number;
  p95: number;
  max: number;
}

export interface BenchRow {
  id: string;
  description: string;
  measured: number;
  limit: number;
  within: boolean;
}

export interface BenchReport {
  result: BenchResult;
  edits: { overall: EditStats; perKind: Record<string, EditStats> };
  rows: BenchRow[];
}

const stats = (values: readonly number[]): EditStats => ({
  count: values.length,
  p50: percentile(values, 50),
  p95: percentile(values, 95),
  max: Math.max(...values),
});

const row = (id: "QA-03" | "QA-04", measured: number): BenchRow => {
  const { description, maxMs } = readTimeBudget(id);
  return { id, description, measured, limit: maxMs, within: measured <= maxMs };
};

export function benchReport(result: BenchResult): BenchReport {
  const kinds = [...new Set(result.edits.map((e) => e.kind))].sort();
  const perKind: Record<string, EditStats> = {};
  for (const kind of kinds)
    perKind[kind] = stats(
      result.edits.filter((e) => e.kind === kind).map((e) => e.ms),
    );
  const overall = stats(result.edits.map((e) => e.ms));
  return {
    result,
    edits: { overall, perKind },
    rows: [
      row("QA-03", median(result.open.coldRunsMs)),
      row("QA-04", overall.p95),
    ],
  };
}

/** The QA-03 (gated) and QA-04 (reported) rows for the budget report. */
export function benchMeasurements(report: BenchReport): Measurement[] {
  const { coldRunsMs } = report.result.open;
  const cold = median(coldRunsMs);
  const warn = cold > readTimeBudget("QA-03").maxMs * WARN_SHARE;
  return [
    timeMeasurement(
      "QA-03",
      cold,
      `median of ${coldRunsMs.length} cold opens in fresh pages (${coldRunsMs.map((n) => Math.round(n)).join(", ")} ms)${warn ? `; warning: over ${WARN_SHARE * 100}% of the limit` : ""}`,
    ),
    timeMeasurement("QA-04", report.edits.overall.p95, "p95 over all edits"),
  ];
}

const ms = (n: number) => `${Math.round(n)} ms`;

export function benchMarkdown(report: BenchReport): string {
  const { result, edits, rows } = report;
  const lines = [
    "## Engine benchmark (QA-03, QA-04)",
    "",
    "QA-03 is the median of the cold opens and gated in CI (ADR 0104); QA-04 is reported, not gated (ADR 0030). Worker timings are unthrottled (Chromium can't throttle workers).",
    "",
    "| Budget | Measured | Limit | Result |",
    "|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.id} | ${ms(r.measured)} | ${ms(r.limit)} | ${r.within ? "within" : "over"} |`,
    ),
    "",
    `${rows.map((r) => `${r.id}: ${r.description}`).join("; ")}.`,
    "",
    `Browser ${result.browser}, page CPU throttle ${result.cpuThrottle}x (it does not reach the worker).`,
    "",
    "| Open | Value |",
    "|---|---|",
    `| Files | ${result.open.files} |`,
    `| Cold open (median of ${result.open.coldRunsMs.length}) | ${ms(median(result.open.coldRunsMs))} (${result.open.coldRunsMs.map(ms).join(", ")}) |`,
    `| Warm open | ${ms(result.open.warmMs)} |`,
    `| Progress events | ${result.open.progressEvents} |`,
    `| Longest gap between progress events | ${ms(result.open.maxProgressGapMs)} |`,
    `| Longest main-thread frame gap | ${ms(result.open.maxFrameGapMs)} |`,
    "",
    "| Edit (apply and project) | Samples | p50 | p95 | Max |",
    "|---|---|---|---|---|",
    ...[["all", edits.overall] as const, ...Object.entries(edits.perKind)].map(
      ([kind, s]) =>
        `| ${kind} | ${s.count} | ${ms(s.p50)} | ${ms(s.p95)} | ${ms(s.max)} |`,
    ),
    "",
  ];
  return lines.join("\n");
}

/** Writes bench.json, bench.md and the `budget-QA-03.json` and `budget-QA-04.json` rows, and appends the markdown to the GitHub step summary when there is one. */
export function writeBenchReport(
  report: BenchReport,
  dir: string = REPORTS_DIR,
): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "bench.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  for (const m of benchMeasurements(report)) writeBudgetMeasurement(m, dir);
  const markdown = benchMarkdown(report);
  writeFileSync(join(dir, "bench.md"), markdown);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}
