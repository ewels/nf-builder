import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CodePane } from "../src/code/code-pane";

describe("code pane status line", () => {
  it("F-717 step 2 UX-27: no code-pane-header; a status line with Ln 1, Col 1, the language name and the format note; the sync status keeps role=status and data-sync", () => {
    const html = renderToStaticMarkup(<CodePane path="main.nf" />);
    expect(html).not.toContain("code-pane-header");
    expect(html).not.toContain("code-pane-path");
    expect(html).toMatch(/<footer[^>]*class="code-status"/);
    expect(html).toContain("Ln 1, Col 1");
    expect(html).toContain("Nextflow");
    expect(html).toContain("Applied as written");
    expect(html).toMatch(
      /<span[^>]*class="code-pane-status"[^>]*role="status"[^>]*data-sync="idle"|<span[^>]*role="status"[^>]*class="code-pane-status"[^>]*data-sync="idle"/,
    );
    // the status line comes after the editor
    expect(html.indexOf("code-pane-body")).toBeLessThan(
      html.indexOf("code-status"),
    );
    expect(renderToStaticMarkup(<CodePane path="README.md" />)).toContain(
      "Markdown",
    );
  });

  it("F-717 step 2 F-210 F-506: a read-only file shows its reason (and Make local copy for a registry file) in the status line", () => {
    const folder = { path: "modules/nf-core/fastqc", module: "nf-core/fastqc" };
    const registry = renderToStaticMarkup(
      <CodePane
        path="modules/nf-core/fastqc/main.nf"
        readOnly="registry"
        registry={folder}
        onLocalCopy={() => undefined}
      />,
    );
    const line = registry.slice(registry.indexOf("<footer"));
    expect(line).toContain(
      "Read-only: registry module nf-core/fastqc. Make a local copy to edit it.",
    );
    expect(line).toMatch(
      /class="btn btn-link btn-sm code-pane-action"[^>]*data-action="make-local-copy"/,
    );
    expect(line).not.toContain("Applied as written");
    const managed = renderToStaticMarkup(
      <CodePane
        path=".nf-builder/layout.json"
        readOnly="managed"
        onLocalCopy={() => undefined}
      />,
    );
    expect(managed).toContain("Read-only: nf-builder keeps .nf-builder/");
    expect(managed).not.toContain("make-local-copy");
  });
});
