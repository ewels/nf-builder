// F-713 end-to-end checks of the builder shell, canvas and details pane redesign (ADR 0103). Values come from tokens.
import { expect, type Page, test } from "@playwright/test";
import {
  canvasReady,
  layoutSettled,
  NODE,
  node,
  openFixture,
  selectNode,
} from "./canvas.ts";
import { SCHEMES, type Scheme } from "./design.ts";
import { tokenColour } from "./tokens.ts";

async function openThemed(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("./");
  await openFixture(page);
  await canvasReady(page);
  await layoutSettled(page);
}

for (const scheme of SCHEMES)
  test(`F-713 step 4 ADR-0103 UX-21: the minimap is 150 by 96 with kind fills and a selection fill, and the attribution sits clear of it in ${scheme}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one browser is enough");
    await openThemed(page, scheme);
    const map = page.locator(".react-flow__minimap");
    const box = await map.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(150);
    expect(Math.round(box?.height ?? 0)).toBe(96);
    const process = page
      .locator(".react-flow__minimap-node.kind-process")
      .first();
    await expect(process).toHaveCSS(
      "fill",
      await tokenColour(page, "--kind-process-bg"),
    );
    await selectNode(page, NODE.greeted);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCount(1);
    await expect(
      page.locator(".react-flow__minimap-node.is-selected"),
    ).toHaveCSS("fill", await tokenColour(page, "--selection"));
    await expect(map.locator(".react-flow__minimap-mask")).toHaveCSS(
      "stroke",
      await tokenColour(page, "--accent"),
    );
    const attribution = await page
      .locator(".react-flow__attribution")
      .boundingBox();
    expect(attribution).not.toBeNull();
    expect(attribution?.y ?? 0).toBeGreaterThanOrEqual(
      (box?.y ?? 0) + (box?.height ?? 0),
    );
    // the node is still there to select
    await expect(node(page, NODE.greeted)).toBeVisible();
  });
