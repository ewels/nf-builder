import type { FileTreeRow } from "@nf-builder/engine";
import { fileSearchRows, fileTreeRows } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilesPanelView, hasRootConfig } from "../src/files/files-panel";

const noop = () => undefined;
const html = (
  rows: readonly FileTreeRow[],
  status: "none" | "loading" | "ready" | "unavailable" = "ready",
  selected: string | null = null,
) =>
  renderToStaticMarkup(
    <FilesPanelView
      status={status}
      message="boom"
      rows={rows}
      selected={selected}
      onSelect={noop}
      onActivate={noop}
    />,
  );
const file = (path: string, problems = 0) => ({
  path,
  language: "nextflow" as const,
  status: problems === 0 ? ("modelled" as const) : ("partial" as const),
  problems,
});

const rows = fileTreeRows({
  files: [
    file("main.nf"),
    file("broken.nf", 1),
    file("modules/nf-core/wordcount/main.nf"),
    file("modules/local/greet/main.nf"),
  ],
  registry: [
    { path: "modules/nf-core/wordcount", module: "nf-core/wordcount" },
  ],
  expanded: new Set(["modules", "modules/nf-core"]),
});

describe("F-210 files panel", () => {
  it('F-210 UX-10 UX-16: with no project the Files panel says "No project open"; the other states say what is happening', () => {
    expect(html([], "none")).toContain("No project open");
    expect(html([], "loading")).toContain("Loading files…");
    expect(html([], "unavailable")).toContain(
      "The files couldn&#x27;t be listed (boom).",
    );
    expect(html(rows)).not.toContain("No project open");
    const full = html(rows);
    expect(full).not.toContain("files-title");
    expect(full).toContain('aria-label="New file"');
    expect(full).toContain('aria-label="New folder"');
    expect(full).toContain('aria-label="Upload files"');
    expect(full).not.toContain("files-hint");
    expect(full).toMatch(/role="status"/);
  });

  it('F-210 UX-16 QA-10: role tree labelled "Project files"; treeitems with aria-level, aria-setsize, aria-posinset and aria-selected, aria-expanded on folders only; exactly one row with tabindex 0', () => {
    const markup = html(rows, "ready", "main.nf");
    expect(markup).toMatch(
      /<ul[^>]*role="tree"[^>]*aria-label="Project files"/,
    );
    const items = markup.match(/<li [^>]*>/g) ?? [];
    expect(items).toHaveLength(rows.length);
    for (const item of items) {
      expect(item).toMatch(/aria-level="\d+"/);
      expect(item).toMatch(/aria-setsize="\d+"/);
      expect(item).toMatch(/aria-posinset="\d+"/);
      expect(item).toMatch(/aria-selected="(true|false)"/);
    }
    const expandable = items.filter((i) => i.includes("aria-expanded"));
    expect(expandable).toHaveLength(
      rows.filter((r) => r.kind === "folder").length,
    );
    expect(items.filter((i) => i.includes('tabindex="0"'))).toHaveLength(1);
    expect(items.find((i) => i.includes('data-path="main.nf"'))).toContain(
      'tabindex="0"',
    );
    // nothing selected: the first row is the tab stop
    expect(
      (html(rows).match(/<li [^>]*>/g) ?? []).filter((i) =>
        i.includes('tabindex="0"'),
      ),
    ).toHaveLength(1);
  });

  it('F-210 UX-16 QA-12: a registry folder shows the text registry titled with its module; a failed file shows the error glyph and the text "1 parse error"', () => {
    const markup = html(rows);
    expect(markup).toContain('title="Registry module nf-core/wordcount"');
    expect(markup).toMatch(/>registry</);
    expect(markup.match(/>registry</g)).toHaveLength(1);
    expect(markup).toContain("1 parse error");
    expect(markup).toContain(
      "This file doesn&#x27;t parse completely: 1 parse error.",
    );
    expect(markup.match(/file-badge/g)).toHaveLength(1);
  });

  it('F-210 UX-16 QA-12: a verbatim file with no problems has a neutral badge, never "0 parse errors"', () => {
    const verbatim = fileTreeRows({
      files: [{ ...file("big.nf"), status: "verbatim" as const }],
      registry: [],
      expanded: new Set(),
    });
    const markup = html(verbatim);
    expect(markup).toContain("file-badge");
    expect(markup).not.toContain("0 parse errors");
    expect(markup).toContain("Not fully parsed");
  });
});

describe("F-716 files panel design", () => {
  const view = (extra: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      <FilesPanelView
        status="ready"
        message={null}
        rows={rows}
        selected="main.nf"
        onSelect={noop}
        onActivate={noop}
        {...extra}
      />,
    );

  it("F-716 step 3 UX-16: Configuration is a full-width button with the gear before New file, New folder and Upload files; no project-name heading", () => {
    const markup = view({ onOpenConfig: noop });
    expect(markup).not.toContain("<h3");
    const header = /<header[\s\S]*?<\/header>/.exec(markup)?.[0] ?? "";
    const names = [
      ...header.matchAll(
        /(?:class="[^"]*files-config[^"]*"|aria-label="([^"]+)")/g,
      ),
    ].map((m) => m[1] ?? "Configuration");
    expect(names).toEqual([
      "Configuration",
      "New file",
      "New folder",
      "Upload files",
      "Files to upload",
    ]);
    expect(header).toMatch(
      /<button[^>]*class="[^"]*btn btn-secondary btn-sm[^"]*files-config[^"]*"[^>]*><svg[\s\S]*?<\/svg>Configuration<\/button>/,
    );
    expect(header.match(/icon-btn-outline/g)).toHaveLength(3);
    // without a root nextflow.config there is no Configuration button
    expect(view()).not.toContain("Configuration");
  });

  it("F-716 step 3 UX-16: the drop text renders only while a drag is over the panel", () => {
    expect(view({ dropTarget: null })).not.toContain("files-hint");
    expect(view({ dropTarget: "" })).toContain(
      "Drop files or a .zip here to add them to the project.",
    );
  });

  it("F-716 step 3 UX-16 QA-10: tree rows have no chevron, mono file names, folder and file icons, indent 8 + 16 per level, aria-expanded kept", () => {
    const markup = view();
    expect(markup).not.toContain("file-chevron");
    const items = markup.match(/<li [^>]*>[\s\S]*?<\/li>/g) ?? [];
    const row = (path: string) =>
      items.find((i) => i.includes(`data-path="${path}"`)) ?? "";
    expect(row("modules")).toContain("padding-inline-start:8px");
    expect(row("modules")).toContain("aria-expanded");
    expect(row("modules/nf-core")).toContain("padding-inline-start:24px");
    expect(row("modules/nf-core/wordcount")).toContain(
      "padding-inline-start:40px",
    );
    expect(row("main.nf")).toContain('class="file-name mono"');
    expect(row("modules")).toContain('class="file-name"');
    for (const item of items)
      if (!item.includes("file-badge"))
        expect(item.match(/<svg/g)?.length).toBe(1);
  });
});

describe("F-407 binary rows", () => {
  it("F-407 FI-32: a binary file's row says Binary and its size, and a text file's does not", () => {
    const tree = fileTreeRows({
      files: [
        file("main.nf"),
        {
          path: "assets/logo.png",
          language: "text" as const,
          status: "plain" as const,
          problems: 0,
          binary: true as const,
          size: 2345,
        },
      ],
      registry: [],
      expanded: new Set(["assets"]),
    });
    const markup = html(tree);
    expect(markup).toContain(">Binary<");
    expect(markup).toContain("2.3 kB");
    expect(markup.match(/>Binary</g)).toHaveLength(1);
  });
});

describe("F-318 files configuration button", () => {
  const view = (onOpenConfig?: () => void) =>
    renderToStaticMarkup(
      <FilesPanelView
        status="ready"
        message={null}
        rows={rows}
        selected={null}
        onSelect={noop}
        onActivate={noop}
        onOpenConfig={onOpenConfig}
      />,
    );

  it("F-318 UX-16 FI-01: Configuration shows above the tree when nextflow.config exists, and not otherwise", () => {
    const out = view(noop);
    expect(out).toContain(">Configuration<");
    expect(out.indexOf(">Configuration<")).toBeLessThan(
      out.indexOf('role="tree"'),
    );
    expect(view()).not.toContain("Configuration");
    expect(
      hasRootConfig([{ path: "nextflow.config" }, { path: "main.nf" }]),
    ).toBe(true);
    expect(hasRootConfig([{ path: "conf/nextflow.config" }])).toBe(false);
  });
});

describe("files search (UX-16, ADR-0130)", () => {
  const results = fileSearchRows({
    files: [file("main.nf"), file("modules/local/greet/main.nf")],
    registry: [],
    query: "main",
  }) as readonly FileTreeRow[];
  const view = (extra: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      <FilesPanelView
        status="ready"
        message={null}
        rows={results}
        selected={null}
        query="main"
        onSelect={noop}
        onActivate={noop}
        onOpenConfig={noop}
        {...extra}
      />,
    );

  it("UX-16 ADR-0130: the search box comes first, above Configuration", () => {
    const markup = view({ query: "", rows });
    expect(markup).toMatch(
      /<search class="files-search">[\s\S]*<input[^>]*type="search"[^>]*aria-label="Search files"/,
    );
    expect(markup).toContain('placeholder="e.g. main.nf or *.config"');
    expect(markup).toContain('maxLength="1000"');
    expect(markup.indexOf("files-search")).toBeLessThan(
      markup.indexOf(">Configuration<"),
    );
    expect(markup).toContain('aria-label="Project files"');
    expect(markup).not.toContain("file-folder");
    expect(markup).toMatch(/role="status"[^>]*><\/p>/);
  });

  it("UX-16 ADR-0130: results are a flat list labelled Search results, with the folder after the name and the path as title", () => {
    const markup = view();
    expect(markup).toContain('aria-label="Search results"');
    expect(markup).toContain('value="main"');
    const items = markup.match(/<li [^>]*>[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('title="main.nf"');
    expect(items[0]).not.toContain("file-folder");
    expect(items[1]).toContain('title="modules/local/greet/main.nf"');
    expect(items[1]).toMatch(
      /main\.nf<\/span><span class="file-folder">modules\/local\/greet<\/span>/,
    );
  });

  it("UX-16 ADR-0130: one status line counts the results, and a status notice wins", () => {
    expect(view()).toMatch(/role="status"[^>]*>2 files found</);
    expect(view({ rows: results.slice(0, 1) })).toMatch(
      /role="status"[^>]*>1 file found</,
    );
    const none = view({ rows: [], query: " zzz " });
    expect(none).toMatch(
      /role="status"[^>]*>No files match &quot;zzz&quot;\.</,
    );
    expect(none).not.toContain('role="tree"');
    expect(none.match(/role="status"/g)).toHaveLength(1);
    expect(view({ notice: { tone: "status", text: "Added." } })).toMatch(
      /role="status"[^>]*>Added\.</,
    );
    expect(view({ status: "loading", rows: [] })).not.toContain("No files");
  });

  it("UX-16 ADR-0130: the status and label follow the query the rows answer, not the typed one", () => {
    const markup = view({ query: "mainx", searched: "main" });
    expect(markup).toContain('value="mainx"');
    expect(markup).toContain("2 files found");
    const before = view({ query: "m", searched: "", rows });
    expect(before).toContain('aria-label="Project files"');
    expect(before).not.toContain("found");
  });
});
