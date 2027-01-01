// F-723 (FI-50 to FI-52): building the map again keeps the settings the user gave it. The settings themselves are edited
// in nf-metro's editor (F-727, ADR 0142).
import { expect, type Page, test } from "@playwright/test";
import {
  drawn,
  editorFrame,
  MMD,
  openStored,
  RENDER_MS,
  svgIsCurrent,
  writeFiles,
} from "./metro.ts";
import { readFile } from "./projects.ts";
import { openPage } from "./rail.ts";

const proc = (name: string) =>
  `process ${name} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${name}'\n}\n`;
const mainNf = (...extra: string[]) =>
  [
    ...["FETCH", "FASTQC", "TRIM", "ALIGN", "REPORT"].map(proc),
    "workflow {",
    "    raw = FETCH(channel.of(1))",
    ...extra.map((call) => `    ${call}`),
    "    FASTQC(raw)",
    "    ALIGN(TRIM(raw))",
    "}",
    "",
  ].join("\n");

const lines = (mmd: string | null) =>
  [...(mmd ?? "").matchAll(/^%%metro line: (.*)$/gm)].map((m) => m[1]);

test("F-723 step 5 FI-51 FI-52: Build from workflow keeps the style, legend, and line names and colours", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await openStored(page, "Hello world", "metro-settings");
  await writeFiles(page, [{ path: "main.nf", text: mainNf() }]);
  await openPage(page, /^Metro map/);
  await page.getByRole("button", { name: "Build from workflow" }).click();
  await drawn(page, "fetch", "trim");

  const built = (await readFile(page, MMD)) ?? "";
  const [main, branch] = lines(built);
  const mine = built
    .replace(`line: ${branch}`, "line: l2 | Quality | #123456")
    .replace(
      "%%metro line:",
      "%%metro style: seqera\n%%metro legend: right\n%%metro line:",
    );
  await writeFiles(page, [
    { path: MMD, text: mine },
    { path: "main.nf", text: mainNf("REPORT(raw)") },
  ]);

  await page.getByRole("button", { name: "Build from workflow…" }).click();
  const dialog = page.getByRole("dialog", { name: "Build from workflow" });
  await expect(dialog).toContainText(
    "style, legend, line names and colours and the ignored processes are kept",
  );
  await dialog.getByRole("button", { name: "Replace map" }).click();
  await dialog.waitFor({ state: "hidden" });
  const after = await readFile(page, MMD);
  expect(after).toContain("%%metro style: seqera\n");
  expect(after).toContain("%%metro legend: right\n");
  expect(lines(after)[0]).toBe(main);
  expect(lines(after).some((l) => l?.endsWith("Quality | #123456"))).toBe(true);
  await drawn(page, "report");
});

/** Picks a theme in the editor's Map settings. */
async function chooseTheme(page: Page, theme: string): Promise<void> {
  await editorFrame(page).locator("#btn-map-settings").click();
  await editorFrame(page).locator("#opt-theme").selectOption(theme);
}

/** A built map of `mainNf()` on the Metro map page. */
async function built(page: Page, name: string): Promise<string> {
  await openStored(page, "Hello world", name);
  await writeFiles(page, [{ path: "main.nf", text: mainNf() }]);
  await openPage(page, /^Metro map/);
  await page.getByRole("button", { name: "Build from workflow" }).click();
  await drawn(page, "fetch", "trim");
  return (await readFile(page, MMD)) ?? "";
}

test("F-727 FI-54: a built map without a title stays built when Map settings puts a theme above its marker", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  const mmd = await built(page, "metro-untitled");
  const untitled = mmd.replace(/^%%metro title: .*\n/m, "");
  expect(untitled).not.toBe(mmd);
  await writeFiles(page, [{ path: MMD, text: untitled }]);
  await expect(editorFrame(page).locator("#preview svg")).not.toContainText(
    "metro-untitled",
  );

  await chooseTheme(page, "seqera");
  await expect
    .poll(() => readFile(page, MMD))
    .toMatch(/^%%metro theme: seqera\n%% Built by nf-builder/);
  await expect
    .poll(() => svgIsCurrent(page), { timeout: RENDER_MS })
    .toBe(true);
  await expect(page.locator(".page-bar .badge")).toHaveCount(0);
});

test("F-727 FI-52: a theme chosen in Map settings is kept by Build from workflow", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(2 * RENDER_MS);
  await built(page, "metro-theme");
  await chooseTheme(page, "tokyo-metro");
  await expect
    .poll(() => readFile(page, MMD))
    .toContain("%%metro theme: tokyo-metro\n");
  await writeFiles(page, [{ path: "main.nf", text: mainNf("REPORT(raw)") }]);

  await page.getByRole("button", { name: "Build from workflow…" }).click();
  const dialog = page.getByRole("dialog", { name: "Build from workflow" });
  await dialog.getByRole("button", { name: "Replace map" }).click();
  await dialog.waitFor({ state: "hidden" });
  expect(await readFile(page, MMD)).toContain("%%metro theme: tokyo-metro\n");
  await drawn(page, "report");
});
