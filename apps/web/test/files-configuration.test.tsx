import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilesPanelView } from "../src/files/files-panel";

describe("F-318 files view and configuration", () => {
  it("F-318 F-720 UX-16 ADR-0132: the Files view has no Configuration button; the configuration is on the rail", () => {
    const markup = renderToStaticMarkup(
      <FilesPanelView
        status="ready"
        message={null}
        rows={[]}
        selected={null}
        onSelect={() => undefined}
        onActivate={() => undefined}
      />,
    );
    expect(markup).not.toContain("Configuration");
    expect(markup).toContain('aria-label="New file"');
  });
});
