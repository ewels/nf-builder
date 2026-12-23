import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { layoutTitle, ogCard, TITLE_AREA } from "../src/og-card.ts";

const docs = fileURLToPath(new URL("../src/content/docs/", import.meta.url));
const pages = readdirSync(docs, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.mdx?$/.test(file))
  .map((file) => ({
    id: file.replace(/\.mdx?$/, ""),
    title: /^title: (.*)$/m.exec(readFileSync(join(docs, file), "utf8"))?.[1],
  }));
const tokens = readFileSync(
  new URL("../../web/src/tokens.css", import.meta.url),
  "utf8",
);
const size = async (png: Buffer) => {
  const { format, width, height } = await sharp(png).metadata();
  return { format, width, height };
};
const card = { format: "png", width: 1200, height: 630 };

describe("ADR-0129: share cards", () => {
  it("draws both variants as 1200x630 PNG images", async () => {
    for (const id of ["index", "build/canvas"]) {
      expect(
        await size(await ogCard({ id, title: "The canvas" }, tokens)),
      ).toEqual(card);
    }
  });

  it("takes markup characters in a title as text", async () => {
    const png = await ogCard({ id: "x", title: "Inputs & <outputs>" }, tokens);
    expect(await size(png)).toEqual(card);
  });

  it.each(pages)("fits the title of $id in the box", async ({ title }) => {
    expect(title).toBeTruthy();
    const layout = await layoutTitle(title as string);
    expect(layout.lines.join(" ")).toBe(title);
    expect(layout.lines.length).toBeLessThanOrEqual(3);
    expect(layout.width).toBeLessThanOrEqual(TITLE_AREA.width);
    expect(layout.height).toBeLessThanOrEqual(TITLE_AREA.height);
    expect(layout.size).toBeLessThanOrEqual(124);
  });

  it("writes the name on the home card", async () => {
    const png = await ogCard(
      { id: "index", title: "Build Nextflow pipelines visually" },
      tokens,
    );
    // stats() reads its input and ignores extract(), so cut the region out first.
    const name = await sharp(png)
      .extract({ left: 164, top: 496, width: 420, height: 80 })
      .png()
      .toBuffer();
    const { channels } = await sharp(name).stats();
    expect(channels[0]?.max).toBeGreaterThan(200);
  });
});
