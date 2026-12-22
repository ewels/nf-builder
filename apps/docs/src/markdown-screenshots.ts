import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

/** Replaces each <Screenshot> tag with a Markdown image. `url` gives the address of a screenshot's light copy. */
export function screenshotsToImages(
  markdown: string,
  url: (name: string) => string,
): string {
  const result = markdown.replace(
    /<Screenshot\s+name="([^"]+)"\s+alt="([^"]+)"\s*\/>/g,
    (_tag, name: string, alt: string) => `![${alt}](${url(name)})`,
  );
  if (result.includes("<Screenshot"))
    throw new Error("A <Screenshot> tag is not name, then alt");
  return result;
}

/** starlight-page-actions copies the page sources, component tags included, to the .md files behind "Copy Markdown". */
export function markdownScreenshots(): AstroIntegration {
  let root = "";
  return {
    name: "markdown-screenshots",
    hooks: {
      "astro:config:done": ({ config }) => {
        root = new URL(config.base, config.site).href.replace(/\/?$/, "/");
      },
      "astro:build:done": ({ dir }) => {
        const dist = fileURLToPath(dir);
        const images = readdirSync(join(dist, "_astro"));
        const url = (name: string) => {
          const file = images.find((f) => f.startsWith(`${name}-light.`));
          if (!file) throw new Error(`No built screenshot called "${name}"`);
          return `${root}_astro/${file}`;
        };
        for (const page of readdirSync(dist, {
          recursive: true,
          encoding: "utf8",
        }).filter((f) => f.endsWith(".md"))) {
          const path = join(dist, page);
          writeFileSync(
            path,
            screenshotsToImages(readFileSync(path, "utf8"), url),
          );
        }
      },
    },
  };
}
