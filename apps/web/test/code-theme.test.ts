/// <reference types="node" />
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import nextflow from "shiki/langs/nextflow.mjs";
import { describe, expect, it } from "vitest";
import {
  CODE_THEME_NAMES,
  CODE_THEME_TOKENS,
  codeTheme,
  EDITOR_FONT,
  rgbToHex,
} from "../src/code/code-theme";

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../src/tokens.css"),
  "utf8",
);

/** The tokens one theme block of tokens.css declares, light over its defaults for dark. */
function tokensOf(theme: "light" | "dark"): Record<string, string> {
  const start =
    theme === "light"
      ? css.indexOf(":root,\n.theme-light {")
      : css.indexOf(".theme-dark,\n:root[data-theme=");
  const block = css.slice(start, css.indexOf("\n}", start));
  const all = Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1] as string,
      (m[2] as string).trim(),
    ]),
  );
  return Object.fromEntries(CODE_THEME_TOKENS.map((t) => [t, all[t] ?? ""]));
}

const SOURCE = "process X { 'hi' // note\n  42 }";

describe("F-706 code themes (ADR 0098)", () => {
  it("F-706 UX-27: the themes are named nf-builder-light and nf-builder-dark and take editor.background from --code-bg", () => {
    expect(CODE_THEME_NAMES).toEqual({
      light: "nf-builder-light",
      dark: "nf-builder-dark",
    });
    for (const theme of ["light", "dark"] as const) {
      const tokens = tokensOf(theme);
      const built = codeTheme(theme, tokens);
      expect(built.name).toBe(CODE_THEME_NAMES[theme]);
      expect(built.type).toBe(theme);
      expect(built.colors?.["editor.background"]).toBe(tokens["--code-bg"]);
    }
  });

  for (const theme of ["light", "dark"] as const) {
    it(`F-706 UX-27: Nextflow keywords, strings, comments and numbers take the ${theme} code tokens`, async () => {
      const tokens = tokensOf(theme);
      const highlighter = await createHighlighterCore({
        langs: [nextflow],
        themes: [codeTheme(theme, tokens)],
        engine: createJavaScriptRegexEngine(),
      });
      const { tokens: lines } = highlighter.codeToTokens(SOURCE, {
        lang: "nextflow",
        theme: CODE_THEME_NAMES[theme],
      });
      const colour = (text: string): string | undefined =>
        lines
          .flat()
          .find((t) => t.content.includes(text))
          ?.color?.toLowerCase();
      expect(colour("process")).toBe(tokens["--code-keyword"]);
      expect(colour("'hi'")).toBe(tokens["--code-string"]);
      expect(colour("// note")).toBe(tokens["--code-comment"]);
      expect(colour("42")).toBe(tokens["--code-number"]);
    });
  }

  it("F-706: a token that is not #rrggbb or is missing is rejected", () => {
    const tokens = tokensOf("light");
    expect(() =>
      codeTheme("light", { ...tokens, "--code-bg": "rgb(1 2 3)" }),
    ).toThrow(/--code-bg/);
    expect(() =>
      codeTheme("light", { ...tokens, "--code-keyword": "#fff" }),
    ).toThrow(/--code-keyword/);
    expect(() => codeTheme("dark", {})).toThrow(/not #rrggbb/);
  });

  it("F-706: rgbToHex reads rgb() and opaque rgba() only, and says which token is wrong otherwise", () => {
    expect(rgbToHex("rgb(138, 47, 158)", "--a")).toBe("#8a2f9e");
    expect(rgbToHex("rgba(0, 0, 0, 1)", "--a")).toBe("#000000");
    for (const bad of [
      "rgba(0, 0, 0, 0.5)",
      "color(srgb 0.1 0.2 0.3)",
      "oklch(60% 0.1 200)",
      "rgb(300, 0, 0)",
      "",
    ])
      expect(() => rgbToHex(bad, "--code-bg"), bad).toThrow(/--code-bg/);
  });
});

describe("F-709 code themes (ADR 0098)", () => {
  it("F-709 step 1 QA-10: editors use JetBrains Mono 12.5/20 and the suggest and hover widgets take token colours", () => {
    expect(EDITOR_FONT).toEqual({ fontSize: 12.5, lineHeight: 20 });
    for (const theme of ["light", "dark"] as const) {
      const tokens = tokensOf(theme);
      const colors = codeTheme(theme, tokens).colors ?? {};
      expect(colors["editorSuggestWidget.background"]).toBe(
        tokens["--surface"],
      );
      expect(colors["editorSuggestWidget.border"]).toBe(tokens["--border"]);
      expect(colors["editorSuggestWidget.foreground"]).toBe(tokens["--text"]);
      expect(colors["editorSuggestWidget.selectedBackground"]).toBe(
        tokens["--selection-subtle"],
      );
      expect(colors["editorSuggestWidget.highlightForeground"]).toBe(
        tokens["--accent"],
      );
      expect(colors["editorHoverWidget.foreground"]).toBe(tokens["--text"]);
    }
  });
});
