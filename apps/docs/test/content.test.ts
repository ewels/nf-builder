import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { screenshotsToImages } from "../src/markdown-screenshots.ts";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const pages = readdirSync(join(src, "content/docs"), {
  recursive: true,
  encoding: "utf8",
}).filter((file) => /\.mdx?$/.test(file));
const read = (page: string): string =>
  readFileSync(join(src, "content/docs", page), "utf8");

describe("ADR-0129: documentation pages", () => {
  it.each(pages)(
    "%s has a description for search, share cards and llms.txt",
    (page) => {
      expect(read(page)).toMatch(/^---\n(?:.*\n)*?description: \S.*\n/);
    },
  );

  it("every screenshot is used and has a light and a dark capture", () => {
    const used = pages.flatMap((page) =>
      [...read(page).matchAll(/<Screenshot\s+name="([^"]+)"/g)].map(
        (m) => m[1],
      ),
    );
    const files = used.flatMap((name) => [
      `${name}-dark.webp`,
      `${name}-light.webp`,
    ]);
    expect(readdirSync(join(src, "assets/screens")).sort()).toEqual(
      [...new Set(files)].sort(),
    );
  });

  it("the Markdown copy of a page has images in place of its Screenshot tags", () => {
    const url = (name: string) => `https://example.org/${name}.webp`;
    for (const page of pages) {
      const tags = read(page).split("<Screenshot").length - 1;
      const images = screenshotsToImages(read(page), url).split(
        "](https://example.org/",
      );
      expect(images.length - 1, page).toBe(tags);
    }
    expect(() => screenshotsToImages('<Screenshot alt="a" />', url)).toThrow();
  });

  it("nothing outside the Pages build ships the docs", () => {
    const root = join(src, "../../..");
    for (const file of [
      "netlify.toml",
      "studio/Dockerfile",
      "studio/Dockerfile.dockerignore",
    ]) {
      expect(existsSync(join(root, file)), file).toBe(true);
      expect(readFileSync(join(root, file), "utf8"), file).not.toContain(
        "apps/docs",
      );
    }
  });
});
