import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  timeMeasurement,
  writeBudgetMeasurement,
} from "../../scripts/bench-report.ts";
import { REPO_ROOT } from "../../scripts/check-common.ts";
import { canvasReady, openProject } from "../canvas.ts";
import { readProject } from "../engine.ts";

// A small project the canvas draws in full: the F-205 fixture (f205-canvas) (one node of every kind).
const PROJECT = join(REPO_ROOT, "tools/oracle/cases/f205-canvas");
const LONG_TASK_MS = 50;
const QUIET_MS = 1000;

// F-702 QA-02: cold load of the app page with the page CPU throttled 4x (the ADR 0029 and 0043 profile). Time to
// interactive is the end of the last long task (over 50 ms) before a 1 s quiet window: load, open and first canvas of the
// f205-canvas fixture. Reported, not gated (ADR 0030, ADR 0104). Only canvasReady and the workspace hook touch the UI.
test("F-702 QA-02: time to interactive of the app page at 4x CPU throttle", async ({
  page,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // from the start of the document, so no long task is missed
  await page.addInitScript(() => {
    const w = window as unknown as { __longTaskEnds: number[] };
    w.__longTaskEnds = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        w.__longTaskEnds.push(e.startTime + e.duration);
    }).observe({ type: "longtask", buffered: true });
  });
  await page.goto("./");
  await openProject(page, readProject(PROJECT));
  await canvasReady(page);

  const tti = await page.evaluate(async (quiet) => {
    const w = window as unknown as { __longTaskEnds: number[] };
    const lastEnd = () => Math.max(0, ...w.__longTaskEnds);
    // wait for a window with no long task
    while (performance.now() - lastEnd() < quiet)
      await new Promise((r) => setTimeout(r, 100));
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      ms: Math.max(lastEnd(), fcp?.startTime ?? 0),
      longTasks: w.__longTaskEnds.length,
    };
  }, QUIET_MS);
  expect(Number.isFinite(tti.ms)).toBe(true);
  expect(tti.ms).toBeGreaterThan(0);
  const row = timeMeasurement(
    "QA-02",
    tti.ms,
    `${tti.longTasks} long tasks over ${LONG_TASK_MS} ms, ended by ${Math.round(tti.ms)} ms after navigation start; ${QUIET_MS} ms quiet window; project f205-canvas`,
  );
  writeBudgetMeasurement(row);
  console.log(`QA-02: ${Math.round(tti.ms)} ms`);
});
