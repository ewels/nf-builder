// The editor languages for Monaco (F-208, F-605, ADR 0003, ADR 0048): their ids, the Nextflow editing rules and Shiki
// highlighting. Only the lazy editor imports this. The JavaScript regex engine means no WASM and no 'wasm-unsafe-eval'
// (QA-30); the Nextflow grammar is the MIT nextflow-io/vscode-language-nextflow one. The two themes are built from the
// design tokens (code-theme.ts, F-706) and follow the page theme. The other grammars load in one lazy chunk on the first
// file that needs one.
import { shikiToMonaco } from "@shikijs/monaco";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import nextflow from "shiki/langs/nextflow.mjs";
import { getEngine } from "../engine/engine-client";
import type { EditorLanguage } from "../files/file-kinds";
import { themeStore } from "../theme/theme-store";
import {
  CODE_THEME_NAMES,
  codeTheme,
  EDITOR_FONT,
  readCodeTokens,
  readFontMono,
} from "./code-theme";
import { registerNextflowHover } from "./hover";
import { monaco, NEXTFLOW_LANGUAGE_ID } from "./monaco";

/** The Monaco theme for the page theme in force now. */
export function currentCodeTheme(): string {
  return CODE_THEME_NAMES[themeStore.getState().resolved];
}

type MonacoForShiki = Parameters<typeof shikiToMonaco>[1];

/** The theme and font every editor is created with. */
export const codeEditorLook = () => ({
  theme: currentCodeTheme(),
  fontFamily: readFontMono(),
  ...EDITOR_FONT,
});

/** shikiToMonaco ends by selecting the first loaded theme, so the page's theme is selected again after every call. */
function bindHighlighting(highlighter: HighlighterCore): void {
  shikiToMonaco(highlighter, monaco as unknown as MonacoForShiki);
  monaco.editor.setTheme(currentCodeTheme());
}

let base: Promise<HighlighterCore | undefined> | undefined;
let extra: Promise<void> | undefined;
let languageDone = false;

/** The highlighter with Nextflow, made once. If Shiki fails the editor still opens with plain tokens, and the next mount tries again. */
function baseHighlighter(): Promise<HighlighterCore | undefined> {
  base ??= (async () => {
    if (!languageDone) registerNextflowLanguage();
    languageDone = true;
    try {
      const highlighter = await createHighlighterCore({
        langs: [nextflow],
        themes: [
          codeTheme("light", readCodeTokens("light")),
          codeTheme("dark", readCodeTokens("dark")),
        ],
        engine: createJavaScriptRegexEngine(),
      });
      bindHighlighting(highlighter);
      return highlighter;
    } catch {
      base = undefined;
      return undefined;
    }
  })();
  return base;
}

/**
 * Makes `id` ready for a model: Nextflow and plain text need the base highlighter only. Any other language loads all
 * the extra grammars once, registers each and binds the highlighting a second and last time, which keeps Shiki's wrapper
 * chain at two (F-605). A failure leaves plain tokens and the next call tries again.
 */
export async function registerLanguage(id: EditorLanguage): Promise<void> {
  const highlighter = await baseHighlighter();
  if (highlighter === undefined) return;
  if (id === "nextflow" || id === "plaintext") return;
  extra ??= (async () => {
    try {
      const { EXTRA_GRAMMARS } = await import("./extra-grammars");
      await highlighter.loadLanguage(
        ...EXTRA_GRAMMARS.flatMap((g) => g.grammar),
      );
      for (const { id: languageId } of EXTRA_GRAMMARS)
        monaco.languages.register({ id: languageId });
      bindHighlighting(highlighter);
    } catch {
      extra = undefined;
    }
  })();
  return extra;
}

function registerNextflowLanguage(): void {
  monaco.languages.register({
    id: NEXTFLOW_LANGUAGE_ID,
    extensions: [".nf"],
    aliases: ["Nextflow"],
  });
  monaco.languages.setLanguageConfiguration(NEXTFLOW_LANGUAGE_ID, {
    comments: { lineComment: "//", blockComment: ["/*", "*/"] },
    brackets: [
      ["{", "}"],
      ["[", "]"],
      ["(", ")"],
    ],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: "'", close: "'", notIn: ["string", "comment"] },
      { open: '"', close: '"', notIn: ["string", "comment"] },
    ],
    surroundingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: "'", close: "'" },
      { open: '"', close: '"' },
    ],
  });
  // the editors follow the page theme, and measure the code font again once the web fonts have loaded
  themeStore.subscribe((state, previous) => {
    if (state.resolved !== previous.resolved)
      monaco.editor.setTheme(currentCodeTheme());
  });
  if (typeof document !== "undefined")
    document.fonts?.addEventListener("loadingdone", () =>
      monaco.editor.remeasureFonts(),
    );
  // hover help for every Nextflow model, the popup's and the Code view's (F-317, UX-43)
  registerNextflowHover(getEngine);
}
