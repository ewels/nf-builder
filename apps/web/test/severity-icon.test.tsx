import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeverityIcon } from "../src/problems/severity-icon";

describe("severity icons", () => {
  it("F-717 step 1 QA-12: each severity draws its own decorative icon (circled !, triangled !, circled i)", () => {
    const html = (s: "error" | "warning" | "suggestion") =>
      renderToStaticMarkup(<SeverityIcon severity={s} />);
    const error = html("error");
    const warning = html("warning");
    const suggestion = html("suggestion");
    expect(error).toContain('data-severity-icon="error"');
    expect(error).toContain("M8 2a6 6 0 110 12A6 6 0 018 2zM8 5v3.5M8 11v.5");
    expect(warning).toContain('data-severity-icon="warning"');
    expect(warning).toContain("M8 2l6.5 11.5h-13z");
    expect(suggestion).toContain('data-severity-icon="suggestion"');
    expect(suggestion).toContain("M8 7.5v3.5M8 5v.5");
    for (const h of [error, warning, suggestion]) {
      expect(h).toContain('aria-hidden="true"');
      expect(h).toContain('width="14"');
    }
  });
});
