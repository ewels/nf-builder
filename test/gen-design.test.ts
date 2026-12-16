import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { contrast, designBook } from "../scripts/design-book.ts";
import {
  frontMatter,
  genDesign,
  readTokens,
  withFrontMatter,
} from "../scripts/gen-design.ts";

const REAL = readFileSync(join(REPO_ROOT, "apps/web/src/tokens.css"), "utf8");

const CSS = `
:root, .theme-light { --accent: #0b7262; --text: #161b22; }
.theme-dark, :root[data-theme="dark"] { --accent: #3ec7a9; --text: #e6ecf1; }
:root, .theme-light, .theme-dark { --space-1: 4px; --radius-1: 4px; --font-ui: "Inter", sans-serif; }
`;

describe("gen:design", () => {
  it("DESIGN.md front matter and the style guide match tokens.css (run pnpm gen:design)", () => {
    const result = genDesign({ check: true });
    expect(result.message).toContain("match");
    expect(result.status).toBe(0);
  });

  it("reads light, dark and shared tokens", () => {
    const tokens = readTokens(CSS);
    expect(tokens.light.find((t) => t.name === "accent")?.value).toBe(
      "#0b7262",
    );
    expect(tokens.dark.get("accent")).toBe("#3ec7a9");
    expect(tokens.shared.get("space-1")?.value).toBe("4px");
  });

  it("puts the accent in colors.primary and keeps the body when replacing the front matter", () => {
    const tokens = readTokens(REAL);
    const accent = tokens.light.find((t) => t.name === "accent")?.value;
    const front = frontMatter(tokens);
    expect(front).toContain(`primary: "${accent}"`);
    const once = withFrontMatter("# Body\n\nText.\n", front);
    expect(once.startsWith("---\n")).toBe(true);
    expect(once.endsWith("# Body\n\nText.\n")).toBe(true);
    expect(withFrontMatter(once, front)).toBe(once);
  });

  it("measures WCAG contrast for the colour pages", () => {
    expect(contrast("#000000", "#ffffff")).toBe(21);
    expect(contrast("#fff", "#fff")).toBe(1);
    expect(contrast("rgb(0 0 0)", "#fff")).toBeNull();
  });

  it("gives every style guide page an id, a folio and the app's stylesheets", () => {
    const html = designBook(
      readTokens(REAL),
      ["03-builder-light.png", "03-builder-dark.png"],
      "../../apps/web/src/",
    );
    const pages = html.match(/<section class="page/g) ?? [];
    expect(pages.length).toBeGreaterThan(10);
    expect(html).toContain(`id="p${pages.length}"`);
    expect(html).toContain('href="../../apps/web/src/tokens.css"');
    expect(html).toContain('href="../../apps/web/src/popup/popup.css"');
  });
});
