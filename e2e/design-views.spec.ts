// The Problems, CodeViews and ReadOnly artboards (F-717, ADR 0103, ADR 0111): the problems panel's rows, filters and
// groups, the code view's status line and Split hint, and the read-only header, note and layout.
import { expect, type Page, test } from "@playwright/test";
import { openProject } from "./canvas.ts";
import { heightOf } from "./design.ts";
import { readProject } from "./engine.ts";
import {
  F309_FIXTURE,
  problemRow,
  problemsPanel,
  problemsReady,
  statusCount,
} from "./problems.ts";

const BROKEN = "process {\n";

/** The F-309 fixture plus a file that doesn't parse: an error group (broken.nf) and a warning group (main.nf). */
async function openWithError(page: Page): Promise<void> {
  await page.goto("./");
  await openProject(page, [
    ...readProject(F309_FIXTURE),
    { path: "broken.nf", text: BROKEN },
  ]);
  await expect(problemsReady(page)).toBeVisible();
  await expect(statusCount(page, "problems")).toHaveAttribute(
    "data-severity",
    "error",
  );
}

test("F-717 step 1 UX-03 QA-12: problem rows sit in fixed columns with a one-line message, a tooltip, a secondary quick fix, line:col and rule", async ({
  page,
}) => {
  await openWithError(page);
  await statusCount(page, "problems").click();
  const panel = problemsPanel(page);
  const rows = problemRow(page);
  await expect(rows).toHaveCount(2);
  const boxes = async (selector: string) =>
    Promise.all(
      (await rows.all()).map(async (row) => {
        const box = await row.locator(selector).boundingBox();
        if (box === null) throw new Error(`no box for ${selector}`);
        return box;
      }),
    );
  const severity = await boxes(".problem-severity");
  const message = await boxes(".problem-message");
  const location = await boxes(".problem-location");
  const rule = await boxes(".problem-code");
  const left = (list: { x: number }[]) => list.map((b) => Math.round(b.x));
  expect(new Set(left(severity)).size).toBe(1);
  expect(new Set(left(location)).size).toBe(1);
  expect(new Set(left(rule)).size).toBe(1);
  expect(new Set(left(message)).size).toBe(1);
  for (let i = 0; i < 2; i++) {
    expect(severity[i]?.x).toBeLessThan(message[i]?.x ?? 0);
    expect((message[i]?.x ?? 0) + (message[i]?.width ?? 0)).toBeLessThanOrEqual(
      (location[i]?.x ?? 0) + 1,
    );
    expect(location[i]?.x).toBeLessThan(rule[i]?.x ?? 0);
  }
  for (const row of await rows.all()) expect(await heightOf(row)).toBe(32);
  const text = rows.first().locator(".problem-message");
  await expect(text).toHaveCSS("white-space", "nowrap");
  await expect(text).toHaveCSS("text-overflow", "ellipsis");

  const warning = problemRow(page, "deprecated-channel");
  const fix = warning.locator(".problem-fix");
  await expect(fix).toHaveClass(/btn-secondary/);
  expect(await heightOf(fix)).toBe(24);
  const fixBox = await fix.boundingBox();
  const messageBox = await warning.locator(".problem-message").boundingBox();
  const locationBox = await warning.locator(".problem-location").boundingBox();
  expect(fixBox?.x).toBeGreaterThanOrEqual(
    (messageBox?.x ?? 0) + (messageBox?.width ?? 0) - 1,
  );
  expect((fixBox?.x ?? 0) + (fixBox?.width ?? 0)).toBeLessThanOrEqual(
    (locationBox?.x ?? 0) + 1,
  );

  await warning.locator(".problem-go").focus();
  await expect(panel.getByRole("tooltip")).toHaveText(
    (await warning.locator(".problem-message").textContent()) ?? "",
  );
  await expect(
    problemRow(page, "syntax").locator('[data-severity-icon="error"]'),
  ).toBeVisible();
  await expect(warning.locator('[data-severity-icon="warning"]')).toBeVisible();
  await expect(rows.first().locator(".problem-severity")).toContainText(
    /Error|Warning/,
  );
  await expect(
    problemRow(page, "syntax").locator(".problem-severity"),
  ).toHaveText("Error");
  await expect(warning.locator(".problem-severity")).toHaveText("Warning");
});
