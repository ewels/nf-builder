// Icon shapes shared by the palette and the canvas (UX-22). Kinds differ by shape as well as colour (QA-12).
import type { CanvasAppearance, PaletteIcon } from "@nf-builder/engine";
import type { JSX } from "react";

/** The design's node kinds (ADR 0101); a class `kind-<kind>` scopes the colours a glyph or node reads. */
export type DesignKind =
  | "process"
  | "workflow"
  | "param"
  | "factory"
  | "operator"
  | "output"
  | "code";

/** `letter` is the short text a kind badge shows in place of the icon (ADR 0103). */
export type Glyph = {
  readonly kind: DesignKind;
  readonly path: string;
  readonly letter: string;
};

export const PALETTE_GLYPHS: Record<PaletteIcon, Glyph> = {
  process: { kind: "process", path: "M4 4h8v8H4z", letter: "P" },
  agent: {
    kind: "process",
    path: "M8 3l1.5 3.5L13 8l-3.5 1.5L8 13l-1.5-3.5L3 8l3.5-1.5z",
    letter: "A",
  },
  workflow: {
    kind: "workflow",
    path: "M3 4h5v3H3zM8 9h5v3H8zM5.5 7v2.5H8",
    letter: "W",
  },
  include: {
    kind: "workflow",
    path: "M8 3v7M5 7.5 8 10.5l3-3M4 13h8",
    letter: "I",
  },
  factory: { kind: "factory", path: "M3 12V6l3 2V6l3 2V4h4v8z", letter: "F" },
  operator: {
    kind: "operator",
    path: "M3 6h10M3 10h10M10 3l3 3-3 3",
    letter: "f",
  },
  params: { kind: "param", path: "M4 4h8M4 8h8M4 12h5", letter: "p" },
  output: { kind: "output", path: "M3 8h8M8 5l3 3-3 3M13 3v10", letter: "o" },
  record: { kind: "code", path: "M3 4h10v8H3zM3 7h10M7 7v5", letter: "R" },
  enum: {
    kind: "code",
    path: "M5 4h7M5 8h7M5 12h7M3 4h.5M3 8h.5M3 12h.5",
    letter: "E",
  },
  function: {
    kind: "code",
    path: "M10 3C8 3 8 5 8 7v2c0 2 0 4-2 4M5.5 7h5",
    letter: "fn",
  },
  plugin: {
    kind: "code",
    path: "M6 3v3M10 3v3M4 6h8v3a4 4 0 0 1-8 0zM8 13v-1",
    letter: "+",
  },
  config: {
    kind: "code",
    path: "M4 4v8M8 4v8M12 4v8M3 6h2M7 10h2M11 7h2",
    letter: "C",
  },
};

/** The palette's glyph where there is one; else a cube for modules, arrows for take and emit, braces for code, a warning triangle. */
export const APPEARANCE_GLYPHS: Record<CanvasAppearance, Glyph> = {
  process: PALETTE_GLYPHS.process,
  agent: PALETTE_GLYPHS.agent,
  module: {
    kind: "process",
    path: "M8 2.5l5 2.5v6l-5 2.5L3 11V5zM3 5l5 2.5L13 5M8 7.5v6",
    letter: "P",
  },
  workflow: PALETTE_GLYPHS.workflow,
  chain: PALETTE_GLYPHS.operator,
  factory: PALETTE_GLYPHS.factory,
  params: PALETTE_GLYPHS.params,
  output: PALETTE_GLYPHS.output,
  take: { kind: "code", path: "M2 8h8M7 5l3 3-3 3M13 3v10", letter: "t" },
  emit: { kind: "code", path: "M3 3v10M6 8h8M11 5l3 3-3 3", letter: "e" },
  code: { kind: "code", path: "M6 4 3 8l3 4M10 4l3 4-3 4", letter: "{}" },
  unparsed: {
    kind: "code",
    path: "M8 2.5 14 13H2zM8 6.5v3M8 11.2v.1",
    letter: "!",
  },
};

/** A glyph in its kind tile; `name` becomes `data-glyph` when given. */
export function GlyphIcon({
  glyph,
  className,
  name,
}: {
  readonly glyph: Glyph;
  readonly className: string;
  readonly name?: string;
}): JSX.Element {
  return (
    <span className={`${className} kind-${glyph.kind}`} data-glyph={name}>
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d={glyph.path} />
      </svg>
    </span>
  );
}

/** The kind's letter on its tint (ADR 0103, QA-12): the letter and the tint together say the kind without the icon. */
export function KindBadge({
  letter,
  kind,
  size = "sm",
}: {
  readonly letter: string;
  readonly kind: DesignKind;
  readonly size?: "sm" | "lg";
}): JSX.Element {
  return (
    <span
      className={`badge kind-${kind} kind-badge${size === "lg" ? " kind-badge-lg" : ""}`}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
