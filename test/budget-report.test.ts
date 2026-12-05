import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  budgetMarkdown,
  budgetVerdict,
  type Measurement,
  mergeMeasurements,
  writeMeasurements,
} from "../scripts/budget-report.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "nf-budget-report-"));
  dirs.push(dir);
  return dir;
};

const row = (
  id: Measurement["id"],
  measured: number,
  limit: number,
  gated: boolean,
  unit: Measurement["unit"] = "ms",
): Measurement => ({
  id,
  description: `${id} description`,
  measured,
  limit,
  unit,
  gated,
  within: measured <= limit,
});

const all = (over: Partial<Record<Measurement["id"], number>> = {}) => [
  row("QA-01", over["QA-01"] ?? 160000, 450000, true, "bytes"),
  row("QA-02", over["QA-02"] ?? 1000, 3000, false),
  row("QA-03", over["QA-03"] ?? 9000, 30000, true),
  row("QA-04", over["QA-04"] ?? 20, 100, false),
  row("QA-05", over["QA-05"] ?? 0, 0, false, "frames"),
  row("QA-06", over["QA-06"] ?? 100000, 300000, true, "bytes"),
];

describe("F-702 budget report", () => {
  it("F-702 QA-01 QA-03 QA-06: a gated measurement over its limit fails the verdict", () => {
    expect(budgetVerdict(all()).ok).toBe(true);
    for (const [id, measured] of [
      ["QA-01", 450001],
      ["QA-03", 30001],
      ["QA-06", 300001],
    ] as const) {
      const verdict = budgetVerdict(all({ [id]: measured }));
      expect(verdict.ok).toBe(false);
      expect(verdict.problems.join("\n")).toContain(id);
    }
  });

  it("F-702 QA-02 QA-04 QA-05: reported measurements over their limit don't fail", () => {
    const verdict = budgetVerdict(
      all({ "QA-02": 9000, "QA-04": 500, "QA-05": 12 }),
    );
    expect(verdict.ok).toBe(true);
    expect(verdict.problems).toEqual([]);
  });

  it("F-702: a missing gated measurement fails", () => {
    for (const id of ["QA-01", "QA-03", "QA-06"]) {
      const verdict = budgetVerdict(all().filter((m) => m.id !== id));
      expect(verdict.ok).toBe(false);
      expect(verdict.problems.join("\n")).toContain(`${id}`);
    }
    // reported rows may be missing
    expect(
      budgetVerdict(all().filter((m) => !["QA-02", "QA-05"].includes(m.id))).ok,
    ).toBe(true);
  });

  it("F-702: the markdown lists all six IDs with measured, limit and gate", () => {
    const md = budgetMarkdown(all().filter((m) => m.id !== "QA-02"));
    for (const id of ["QA-01", "QA-02", "QA-03", "QA-04", "QA-05", "QA-06"])
      expect(md).toContain(id);
    expect(md).toContain("160.0 kB");
    expect(md).toContain("450.0 kB");
    expect(md).toContain("9000 ms");
    expect(md).toContain("gated");
    expect(md).toContain("reported");
    expect(md).toMatch(/QA-02.*not measured/);
  });

  it("F-702: written measurements merge from nested artifact folders, one file or several rows each", () => {
    const dir = tmp();
    const [qa1, qa2, qa3] = all();
    writeMeasurements([qa1 as Measurement], join(dir, "a/budget-QA-01.json"));
    writeMeasurements(
      [qa2 as Measurement, qa3 as Measurement],
      join(dir, "b/c/budget-bench.json"),
    );
    mkdirSync(join(dir, "d"));
    writeFileSync(join(dir, "d/other.json"), "{}");
    expect(
      mergeMeasurements(dir)
        .map((m) => m.id)
        .sort(),
    ).toEqual(["QA-01", "QA-02", "QA-03"]);
    expect(mergeMeasurements(join(dir, "none"))).toEqual([]);
  });

  it("F-702 QA-01 QA-03 QA-06: the CLI exits 1 on a gated breach and 0 when every gated budget is within", () => {
    const script = fileURLToPath(
      new URL("../scripts/budget-report.ts", import.meta.url),
    );
    const run = (rows: Measurement[]) => {
      const dir = tmp();
      writeMeasurements(rows, join(dir, "budget-all.json"));
      return spawnSync("node", [script, dir], {
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_ACTIONS: "" },
      }).status;
    };
    expect(run(all())).toBe(0);
    expect(run(all({ "QA-03": 31000 }))).toBe(1);
    // a gated budget with no row fails too
    expect(run(all().filter((m) => m.id !== "QA-06"))).toBe(1);
  });
});
