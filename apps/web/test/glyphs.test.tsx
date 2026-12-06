// @vitest-environment jsdom
import type { CanvasAppearance, PaletteIcon } from "@nf-builder/engine";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { APPEARANCE_GLYPHS } from "../src/canvas/canvas-nodes";
import { type DesignKind, GlyphIcon, PALETTE_GLYPHS } from "../src/glyphs";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PALETTE_KINDS: Record<PaletteIcon, DesignKind> = {
  process: "process",
  agent: "process",
  workflow: "workflow",
  include: "workflow",
  factory: "factory",
  operator: "operator",
  params: "param",
  output: "output",
  record: "code",
  enum: "code",
  function: "code",
  plugin: "code",
  config: "code",
};
const APPEARANCE_KINDS: Record<CanvasAppearance, DesignKind> = {
  process: "process",
  agent: "process",
  module: "process",
  workflow: "workflow",
  chain: "operator",
  factory: "factory",
  params: "param",
  output: "output",
  take: "code",
  emit: "code",
  code: "code",
  unparsed: "code",
};

function render(kind: DesignKind): HTMLElement {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <GlyphIcon glyph={{ kind, path: "M0 0", letter: "x" }} className="x" />,
    ),
  );
  return host;
}

describe("F-708 UX-22 QA-12 glyph kinds", () => {
  it("F-708 UX-22: every palette icon maps to a design kind", () => {
    for (const [icon, kind] of Object.entries(PALETTE_KINDS))
      expect(PALETTE_GLYPHS[icon as PaletteIcon].kind, icon).toBe(kind);
  });

  it("F-713 ADR-0103 UX-22: every glyph has the kind letter the design uses", () => {
    expect(
      Object.fromEntries(
        Object.entries(PALETTE_GLYPHS).map(([k, g]) => [k, g.letter]),
      ),
    ).toEqual({
      process: "P",
      agent: "A",
      workflow: "W",
      include: "I",
      factory: "F",
      operator: "f",
      params: "p",
      output: "o",
      record: "R",
      enum: "E",
      function: "fn",
      plugin: "+",
      config: "C",
    });
    expect(
      Object.fromEntries(
        Object.entries(APPEARANCE_GLYPHS).map(([k, g]) => [k, g.letter]),
      ),
    ).toMatchObject({
      module: "P",
      take: "t",
      emit: "e",
      code: "{}",
      unparsed: "!",
    });
  });

  it("F-708 UX-22: every canvas appearance maps to a design kind", () => {
    for (const [appearance, kind] of Object.entries(APPEARANCE_KINDS))
      expect(
        APPEARANCE_GLYPHS[appearance as CanvasAppearance].kind,
        appearance,
      ).toBe(kind);
  });

  it("F-708 UX-22: a glyph carries kind-<kind>, never a tone class", () => {
    for (const kind of new Set(Object.values(PALETTE_KINDS))) {
      const span = render(kind).firstElementChild;
      expect(span?.classList.contains(`kind-${kind}`), kind).toBe(true);
      expect(span?.className).not.toMatch(/tone-/);
      expect(span?.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
    }
  });
});
