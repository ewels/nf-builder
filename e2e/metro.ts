// Helpers for the metro map end-to-end tests (F-607).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { canvasReady, layoutSettled } from "./canvas.ts";
import { appStarted, readFile, type WorkspaceHook } from "./projects.ts";
import { createFromTemplate } from "./templates.ts";

/** How long a drawing may take: the first one loads the runtime. */
export const RENDER_MS = 150_000;

export const MMD = "assets/metro_map.mmd";
export const SVG = "docs/images/metro_map.svg";

/** The CLI-rendered golden of a template or upstream example: `.mmd` or `.svg` (the oracle checks them against the pinned nf-metro). */
export const goldenFile = (
  name: string,
  ext: "mmd" | "svg",
  dir: "templates" | "upstream" = "templates",
): string =>
  readFileSync(
    join(REPO_ROOT, "packages/engine/test/metro", dir, `${name}.${ext}`),
    "utf8",
  );

const HEADER = "%% Built by nf-builder from the entry workflow.";

const sha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/** A map text with the builder's marker line, so the app treats it as its own. */
export const withMarker = (body: string): string => `${HEADER}\n${body}`;

/** The hash an SVG's source marker names, or null. */
export const markerHash = (svg: string | null): string | null =>
  /<!-- nf-builder: rendered from \S+ sha256:([0-9a-f]{64}) -->/.exec(
    svg ?? "",
  )?.[1] ?? null;

/** The SVG without its marker line, as nf-metro's CLI writes it. */
export const withoutMarker = (svg: string): string =>
  svg.replace(/<!-- nf-builder: rendered from [^>]*-->\n?/, "");

/** True when the project's SVG was rendered from the project's current `.mmd`. */
export async function svgIsCurrent(page: Page): Promise<boolean> {
  const mmd = await readFile(page, MMD);
  if (mmd === null) return false;
  return markerHash(await readFile(page, SVG)) === sha256(mmd);
}

export const editorFrame = (page: Page): FrameLocator =>
  page.frameLocator('iframe[title="Metro map editor"]');

export const station = (page: Page, id: string): Locator =>
  editorFrame(page).locator(`#preview [data-station-id="${id}"]`).first();

/** The editor on the page shows these stations. */
export async function drawn(page: Page, ...ids: string[]): Promise<void> {
  await expect(editorFrame(page).locator("#preview svg")).toBeVisible({
    timeout: RENDER_MS,
  });
  for (const id of ids)
    await expect(station(page, id)).toBeAttached({ timeout: RENDER_MS });
}

/** Writes the open project's files through the workspace; a null text deletes. */
export async function writeFiles(
  page: Page,
  files: { path: string; text: string | null }[],
): Promise<void> {
  await page.evaluate(
    (list) =>
      (
        window as unknown as { nfBuilderEngine: WorkspaceHook }
      ).nfBuilderEngine.writeFiles(list),
    files,
  );
}

/** A new stored project from a template, with its canvas ready. */
export async function openStored(
  page: Page,
  template: string,
  name: string,
): Promise<void> {
  await page.goto("./");
  await appStarted(page);
  await createFromTemplate(page, template, name);
  await canvasReady(page);
  await layoutSettled(page);
}

/** The metro map's runtime files a page has requested so far. */
export function watchMetroRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/metro/"))
      urls.push(request.url());
  });
  return urls;
}

/** The SVG with the builder's source marker for `mmdText` after the XML declaration (mirrors the engine's `withSourceMarker`, ADR 0097). */
export function markedSvg(svg: string, mmdText: string): string {
  const marker = `<!-- nf-builder: rendered from ${MMD} sha256:${sha256(mmdText)} -->`;
  const clean = withoutMarker(svg);
  const declaration = /^<\?xml[^>]*\?>\s*/.exec(clean);
  if (declaration === null) return `${marker}\n${clean}`;
  return `${declaration[0].replace(/\s*$/, "\n")}${marker}\n${clean.slice(declaration[0].length)}`;
}

/**
 * Creates a stored project from the samplesheet-multiqc template (Generate metro map off) and writes its golden `.mmd`
 * and its golden SVG marked for that exact `.mmd`, so the SVG is current and nothing is drawn. The project is stored, so
 * the Build from workflow dialog can open. Expects the page's colour scheme and viewport to be set already.
 */
export async function openMetroFixture(page: Page): Promise<void> {
  // the golden is the generator's own text, marker line included
  const mmd = goldenFile("samplesheet-multiqc", "mmd");
  await openStored(page, "Samplesheet to MultiQC", "metro-fixture");
  await writeFiles(page, [
    { path: MMD, text: mmd },
    {
      path: SVG,
      text: markedSvg(goldenFile("samplesheet-multiqc", "svg"), mmd),
    },
  ]);
}
