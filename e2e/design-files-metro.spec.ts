// F-716 end-to-end checks of the meta.yml form, the Files view and the metro map against the MetaYml and FilesMetro
// artboards (ADR 0103, ADR 0110). Colours come from tokens (e2e/tokens.ts); every wait goes past "Loading the form…".
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, openProject } from "./canvas.ts";
import { SCHEMES, type Scheme } from "./design.ts";
import { readProject } from "./engine.ts";
import { openPathInUi } from "./markdown.ts";
import { WIDE } from "./read-only.ts";
import { tokenColour } from "./tokens.ts";

const CASES = join(REPO_ROOT, "tools/oracle/cases");
const INPUTS = join(CASES, "f604-inputs");
const META = "modules/local/legacy_count/meta.yml";

async function openMeta(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize(WIDE);
  await page.goto("./");
  await openProject(page, readProject(INPUTS));
  await canvasReady(page);
  expect(await openPathInUi(page, META)).toBe("file");
  const form = page.locator('[data-spec-state="ready"]');
  await expect(form).toBeVisible();
  await expect(form.getByText("Loading the form…")).toHaveCount(0);
}

test("F-716 step 2 FI-20: the meta.yml details show the mono path, 'Module spec (YAML)' and the warning-tinted problem note", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  await openMeta(page, "light");
  const details = page.getByRole("complementary", { name: "Details" });
  const name = details.locator(".details-name");
  await expect(name).toHaveText(META);
  await expect(name).toHaveCSS("font-family", /mono|Mono/i);
  await expect(details.locator(".details-kind")).toHaveText(
    "Module spec (YAML)",
  );
  const note = details.locator(".details-problem-note");
  await expect(note).toContainText("problem");
  await expect(note).toHaveCSS(
    "background-color",
    await tokenColour(page, "--warning-subtle"),
  );
  await expect(note).toHaveCSS(
    "color",
    await tokenColour(page, "--warning-text"),
  );
});
