import { getCollection } from "astro:content";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { OGImageRoute } from "astro-og-canvas";
import sharp from "sharp";
import { readTokens } from "../../../../../scripts/gen-design.ts";
import tokensCss from "../../../../web/src/tokens.css?raw";

const entries = await getCollection("docs");
const font = (file: string) =>
  createRequire(import.meta.url).resolve(`@expo-google-fonts/inter/${file}`);

// CanvasKit reads bitmaps only.
const logo = "node_modules/.astro/og-mark.png";
await mkdir("node_modules/.astro", { recursive: true });
await sharp("src/assets/mark.svg", { density: 600 })
  .resize({ width: 96 })
  .png()
  .toFile(logo);

const { dark } = readTokens(tokensCss);
const rgb = (name: string): [number, number, number] => {
  const hex = /^#(..)(..)(..)$/.exec(dark.get(name) ?? "");
  if (!hex) throw new Error(`--${name} is not a #rrggbb colour`);
  const [r, g, b] = hex.slice(1).map((pair) => Number.parseInt(pair, 16));
  return [r as number, g as number, b as number];
};

export const { getStaticPaths, GET } = await OGImageRoute({
  pages: Object.fromEntries(entries.map((entry) => [entry.id, entry.data])),
  getImageOptions: (_path, page) => ({
    title: page.title,
    description: page.description ?? "",
    logo: { path: logo, size: [96] },
    bgGradient: [rgb("surface")],
    border: { color: rgb("brand"), width: 16, side: "inline-start" },
    padding: 70,
    fonts: [
      font("600SemiBold/Inter_600SemiBold.ttf"),
      font("400Regular/Inter_400Regular.ttf"),
    ],
    font: {
      title: {
        color: rgb("text"),
        size: 68,
        lineHeight: 1.2,
        weight: "SemiBold",
        families: ["Inter"],
      },
      description: {
        color: rgb("text-muted"),
        size: 34,
        lineHeight: 1.45,
        families: ["Inter"],
      },
    },
  }),
});
