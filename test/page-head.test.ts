import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../scripts/check-common.ts";

const read = (path: string): string =>
  readFileSync(join(REPO_ROOT, path), "utf8");
const html = read("apps/web/index.html");

describe("the app page's metadata", () => {
  it.each([
    'name="description"',
    'rel="canonical"',
    'rel="icon"',
    'rel="apple-touch-icon"',
    'property="og:title"',
    'property="og:description"',
    'property="og:url"',
    'property="og:image"',
    'property="og:image:alt"',
    'name="twitter:card"',
  ])("the head has %s once", (attribute) => {
    expect(html.split(attribute)).toHaveLength(2);
  });

  it("theme-color is the header's colour, --surface, in each theme", () => {
    const surfaces = [
      ...read("apps/web/src/tokens.css").matchAll(/--surface: (#\w+);/g),
    ].map((m) => m[1]);
    const colour = (scheme: string) =>
      new RegExp(
        `name="theme-color" content="(#\\w+)" media="\\(prefers-color-scheme: ${scheme}\\)"`,
      ).exec(html)?.[1];
    expect(colour("light")).toBe(surfaces[0]);
    expect(colour("dark")).toBe(surfaces[1]);
  });

  it("the app and the docs have the same icon", () => {
    expect(read("apps/web/public/favicon.svg")).toBe(
      read("apps/docs/public/favicon.svg"),
    );
  });
});
