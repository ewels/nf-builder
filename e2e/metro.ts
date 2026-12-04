// Helpers for the metro map end-to-end tests (F-607).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { readFile } from "./projects.ts";

export const MMD = "assets/metro_map.mmd";
export const SVG = "docs/images/metro_map.svg";

/** The CLI-rendered golden of a template: `.mmd` or `.svg` (the oracle checks them against the pinned nf-metro). */
export const goldenFile = (template: string, ext: "mmd" | "svg"): string =>
  readFileSync(
    join(
      REPO_ROOT,
      "packages/engine/test/metro/templates",
      `${template}.${ext}`,
    ),
    "utf8",
  );

const sha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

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

/** The metro map's runtime files a page has requested so far. */
export function watchMetroRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/metro/"))
      urls.push(request.url());
  });
  return urls;
}
