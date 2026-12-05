import { expect, test } from "@playwright/test";
import {
  framesMeasurement,
  readTimeBudget,
  writeBudgetMeasurement,
} from "../../scripts/bench-report.ts";
import { canvasReady, openProject } from "../canvas.ts";
import { framesOver } from "../trace.ts";
import { generate300 } from "./canvas-300.ts";

const STEPS = 80;

// F-702 QA-05: pan and zoom a canvas of 300 nodes and count the frames over the budget's limit, from a Chromium trace.
// Reported, not gated (ADR 0030, ADR 0104). Only canvasReady and the workspace hook touch the UI, so a restyle can't break it.
test("F-702 QA-05: pan and zoom on a 300-node canvas, frames over 32 ms from a trace", async ({
  page,
  browser,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "performance traces are Chromium only");
  const limit = readTimeBudget("QA-05").maxMs;
  await page.goto("./");
  await openProject(page, generate300());
  await canvasReady(page);
  const width = page.viewportSize()?.width ?? 1440;
  // the pane's top-right corner is clear of nodes after the fit-to-view and of the floating controls
  const corner = { x: width - 16, y: 96 };
  // one input per frame, so a gap between frames is the page being slow, not idle
  const frame = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));

  await browser.startTracing(page, {
    categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"],
  });
  await page.mouse.move(corner.x, corner.y);
  for (let i = 0; i < STEPS; i++) {
    await page.mouse.wheel(0, i < STEPS / 2 ? -60 : 60);
    await frame();
  }
  await page.mouse.down();
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    await page.mouse.move(
      corner.x - 400 * Math.sin(t * Math.PI),
      corner.y + 300 * t,
    );
    await frame();
  }
  await page.mouse.up();
  const trace = JSON.parse((await browser.stopTracing()).toString("utf8"));

  const stats = framesOver(trace, limit);
  // a trace with almost no frames would pass QA-05 by drawing nothing
  expect(stats.frames).toBeGreaterThan(STEPS);
  const row = framesMeasurement(
    stats.over,
    `${stats.frames} frames drawn, longest ${Math.round(stats.max)} ms, over ${limit} ms: ${stats.over}${stats.fallback ? "; commit-interval fallback, includes input round-trip latency and over-states jank" : ""}`,
  );
  writeBudgetMeasurement(row);
  console.log(`QA-05: ${row.detail}`);
});
