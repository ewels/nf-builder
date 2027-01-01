// F-727 (ADR 0142): nf-metro's editor, vendored and served at metro/playground/ from our own origin, under the policy.
import { expect, test } from "@playwright/test";
import { watchForCspViolations } from "./csp.ts";
import { appStarted } from "./projects.ts";
import { PREVIEW_ORIGIN } from "./urls.ts";

const MAP = `%%metro title: Two steps
%%metro line: main | Main | #4f7cff
graph LR
    trim[Trim]
    align[Align]
    trim -->|main| align
`;

interface Drawing {
  type: "drawing";
  svg: string | null;
  error: string | null;
}

declare global {
  interface Window {
    __editor?: { type: string }[];
  }
}

test("F-727 QA-30: the editor in a frame draws a map it is sent, under the policy and from this origin alone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser is enough");
  test.setTimeout(180_000);
  const watch = await watchForCspViolations(page);
  const urls: string[] = [];
  page.context().on("request", (request) => urls.push(request.url()));
  await page.goto("./");
  await appStarted(page);

  // the app's page as the host, as the Metro map page will be
  await page.evaluate(() => {
    const messages: { type: string }[] = [];
    window.__editor = messages;
    const frame = document.createElement("iframe");
    frame.title = "Metro map editor";
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    window.addEventListener("message", (event) => {
      if (event.source === frame.contentWindow) messages.push(event.data);
    });
    frame.src = "metro/playground/index.html";
    document.body.append(frame);
  });
  const messages = () => page.evaluate(() => window.__editor ?? []);
  await expect
    .poll(async () => (await messages()).some((m) => m.type === "ready"))
    .toBe(true);
  await page.evaluate((source) => {
    document
      .querySelector<HTMLIFrameElement>('iframe[title="Metro map editor"]')
      ?.contentWindow?.postMessage({ type: "load", source }, location.origin);
  }, MAP);
  const drawing = async () =>
    (await messages()).find((m) => m.type === "drawing") as Drawing | undefined;
  await expect.poll(drawing, { timeout: 150_000 }).toBeDefined();
  expect((await drawing())?.error).toBeNull();
  expect((await drawing())?.svg).toContain("<svg");
  const editor = page.frameLocator('iframe[title="Metro map editor"]');
  await expect(
    editor.locator('[data-station-id="trim"]').first(),
  ).toBeVisible();

  expect(await watch.violations()).toEqual([]);
  const frame = page.frames().find((f) => f.url().includes("/playground/"));
  expect(await frame?.evaluate(() => window.__cspViolations)).toEqual([]);
  expect(watch.consoleErrors).toEqual([]);
  expect(urls.some((u) => u.includes("/metro/playground/worker.js"))).toBe(
    true,
  );
  expect(
    urls.filter(
      (u) => !(u.startsWith(PREVIEW_ORIGIN) || /^(blob|data):/.test(u)),
    ),
  ).toEqual([]);
});
