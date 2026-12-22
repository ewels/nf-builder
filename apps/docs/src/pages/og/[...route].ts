import { getCollection } from "astro:content";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { OGImageRoute } from "astro-og-canvas";
import sharp from "sharp";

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

// The dark theme's surface, text, text-muted and brand tokens.
export const { getStaticPaths, GET } = await OGImageRoute({
  pages: Object.fromEntries(
    entries.map((entry) => [entry.id || "index", entry.data]),
  ),
  getImageOptions: (_path, page) => ({
    title: page.title,
    description: page.description ?? "",
    logo: { path: logo, size: [96] },
    bgGradient: [[21, 25, 31]],
    border: { color: [13, 192, 157], width: 16, side: "inline-start" },
    padding: 70,
    fonts: [
      font("600SemiBold/Inter_600SemiBold.ttf"),
      font("400Regular/Inter_400Regular.ttf"),
    ],
    font: {
      title: {
        color: [232, 236, 241],
        size: 68,
        lineHeight: 1.2,
        weight: "SemiBold",
        families: ["Inter"],
      },
      description: {
        color: [170, 179, 192],
        size: 34,
        lineHeight: 1.45,
        families: ["Inter"],
      },
    },
  }),
});
