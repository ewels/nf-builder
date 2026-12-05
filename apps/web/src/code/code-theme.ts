// Monaco colours from the design tokens (F-706, ADR 0098): one Shiki theme per page theme, built from the --code-* tokens
// and a few surface tokens, so the editor and the page change together and a token edit reaches the editor too.
import type { ThemeRegistrationRaw } from "shiki/core";
import type { ResolvedTheme } from "../theme/theme-store";

export const CODE_THEME_NAMES: Readonly<Record<ResolvedTheme, string>> = {
  light: "nf-builder-light",
  dark: "nf-builder-dark",
};

/** The custom properties a code theme reads. */
export const CODE_THEME_TOKENS: readonly string[] = [
  "--code-bg",
  "--code-gutter",
  "--code-line-number",
  "--code-keyword",
  "--code-string",
  "--code-type",
  "--code-comment",
  "--code-number",
  "--text",
  "--selection-subtle",
  "--surface",
  "--border",
  "--success-subtle",
  "--danger-subtle",
  "--surface-2",
  "--accent",
];

const hex = (n: number): string => n.toString(16).padStart(2, "0");

/**
 * A computed colour as `#rrggbb`. Only plain opaque rgb notation is read: Monaco takes
 * opaque `#rrggbb`, so a translucent or wide-gamut token is an error here, not a guess.
 */
export function rgbToHex(computed: string, name: string): string {
  const m =
    /^rgba?\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})(?:,\s*(1(?:\.0+)?))?\s*\)$/.exec(
      computed.trim(),
    );
  const channels = m?.slice(1, 4).map(Number) as number[] | undefined;
  if (!channels || channels.some((c) => c > 255))
    throw new Error(
      `code theme: ${name} resolves to "${computed}", not an opaque rgb colour`,
    );
  return `#${channels.map(hex).join("")}`;
}

/**
 * Reads the tokens as `theme` sets them, through a hidden probe that carries the theme's scoping class. The browser
 * resolves each one to its rgb form, which becomes `#rrggbb`: the built stylesheet may spell a colour shorter.
 */
export function readCodeTokens(
  theme: ResolvedTheme,
  doc: Document = document,
): Readonly<Record<string, string>> {
  const probe = doc.createElement("div");
  probe.className = `theme-${theme}`;
  probe.hidden = true;
  doc.body.append(probe);
  try {
    return Object.fromEntries(
      CODE_THEME_TOKENS.map((name) => {
        probe.style.color = `var(${name})`;
        return [name, rgbToHex(getComputedStyle(probe).color, name)];
      }),
    );
  } finally {
    probe.remove();
  }
}

/** The editor text size and line height (design: 12.5/20), shared by every Monaco editor. */
export const EDITOR_FONT = { fontSize: 12.5, lineHeight: 20 } as const;

/** The monospace stack, so Monaco measures the font the page loads. */
export function readFontMono(doc: Document = document): string {
  return getComputedStyle(doc.documentElement)
    .getPropertyValue("--font-mono")
    .trim();
}

/** A Shiki theme for Monaco. Monaco takes `#rrggbb` only, so anything else is an error, not a silent default. */
export function codeTheme(
  theme: ResolvedTheme,
  tokens: Readonly<Record<string, string>>,
): ThemeRegistrationRaw {
  const get = (name: string): string => {
    const value = tokens[name];
    if (value === undefined || !/^#[0-9a-f]{6}$/i.test(value))
      throw new Error(
        `code theme: ${name} is not #rrggbb: ${value ?? "unset"}`,
      );
    return value;
  };
  const foreground = get("--text");
  return {
    name: CODE_THEME_NAMES[theme],
    type: theme,
    fg: foreground,
    bg: get("--code-bg"),
    colors: {
      "editor.background": get("--code-bg"),
      "editor.foreground": foreground,
      "editorGutter.background": get("--code-gutter"),
      "editorLineNumber.foreground": get("--code-line-number"),
      "editorLineNumber.activeForeground": foreground,
      "editor.lineHighlightBackground": get("--surface-2"),
      "editor.selectionBackground": get("--selection-subtle"),
      "editor.inactiveSelectionBackground": get("--selection-subtle"),
      "editorWidget.background": get("--surface"),
      "editorWidget.border": get("--border"),
      "editorHoverWidget.background": get("--surface"),
      "editorHoverWidget.border": get("--border"),
      "editorHoverWidget.foreground": foreground,
      "editorSuggestWidget.background": get("--surface"),
      "editorSuggestWidget.border": get("--border"),
      "editorSuggestWidget.foreground": foreground,
      "editorSuggestWidget.selectedBackground": get("--selection-subtle"),
      "editorSuggestWidget.highlightForeground": get("--accent"),
      "diffEditor.insertedTextBackground": get("--success-subtle"),
      "diffEditor.removedTextBackground": get("--danger-subtle"),
    },
    settings: [
      { settings: { foreground, background: get("--code-bg") } },
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: get("--code-comment") },
      },
      {
        scope: ["string", "string.quoted", "punctuation.definition.string"],
        settings: { foreground: get("--code-string") },
      },
      {
        scope: ["constant.numeric", "constant.language"],
        settings: { foreground: get("--code-number") },
      },
      {
        scope: [
          "keyword",
          "storage",
          "storage.type",
          "storage.modifier",
          "keyword.control",
          "keyword.operator.new",
        ],
        settings: { foreground: get("--code-keyword") },
      },
      {
        scope: [
          "entity.name.type",
          "entity.name.class",
          "support.type",
          "support.class",
        ],
        settings: { foreground: get("--code-type") },
      },
    ],
  };
}
