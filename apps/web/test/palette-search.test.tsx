import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KindBadge } from "../src/palette/palette-glyph";
import { PaletteSearch } from "../src/palette/palette-search";

describe("F-713 step 3 palette search and kind badge", () => {
  it("F-713 step 3 UX-11 QA-12: the search field has a search icon, a / key hint and the placeholder Search components", () => {
    const html = renderToStaticMarkup(
      <PaletteSearch value="" onChange={() => undefined} />,
    );
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('placeholder="Search components"');
    expect(html).toMatch(/<kbd[^>]*>\/<\/kbd>/);
    expect(html).toContain('aria-label="Search components"');
  });

  it("F-713 step 3 UX-22 QA-12: a kind badge shows its letter on the kind's tint, in two sizes", () => {
    const sm = renderToStaticMarkup(<KindBadge letter="P" kind="process" />);
    expect(sm).toContain('class="badge k-process kind-badge"');
    expect(sm).toContain(">P<");
    const lg = renderToStaticMarkup(
      <KindBadge letter="fn" kind="code" size="lg" />,
    );
    expect(lg).toContain("k-code");
    expect(lg).toContain("kind-badge-lg");
    expect(lg).toContain(">fn<");
  });
});
