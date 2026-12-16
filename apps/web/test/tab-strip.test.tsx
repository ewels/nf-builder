import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { changesTabFor, fileTabFor } from "../src/canvas/canvas-store";
import { GLYPH_PATHS } from "../src/shell/icons";
import { TabStripView } from "../src/shell/tab-strip";

const noop = () => undefined;

const strip = (tabs: Parameters<typeof TabStripView>[0]["tabs"]) =>
  TabStripView({
    tabs,
    activeTab: tabs[0]?.id ?? null,
    onSelect: noop,
    onClose: noop,
  });

const children = (element: ReactElement): ReactNode[] =>
  [(element.props as { children: ReactNode }).children].flat();

describe("F-713 tab strip", () => {
  it("F-713 UX-20 ADR-0103: the strip is the tablist then the Open file button; it has no controls slot and no view-mode toggle", () => {
    const some = children(
      strip([
        {
          kind: "workflow",
          id: "main.nf#",
          path: "main.nf",
          workflow: null,
          label: "main.nf",
          mode: "graph",
          readOnly: null,
        },
      ]),
    );
    expect(some).toHaveLength(2);
    const html = renderToStaticMarkup(strip([]));
    expect(html).toContain("No files open");
    expect(html).toContain('aria-label="Open file"');
    expect(html).not.toContain("view-mode");
  });
});

describe("F-703 read-only tab strip", () => {
  it("F-703 UX-04 UX-20 AR-23: the read-only tab strip shows the workflow tabs only, with no Open file button", () => {
    const tab = {
      kind: "workflow",
      id: "main.nf#",
      path: "main.nf",
      workflow: null,
      label: "main.nf",
      mode: "split",
      readOnly: null,
    } as const;
    const html = (readOnly: boolean) =>
      renderToStaticMarkup(
        TabStripView({
          tabs: [tab],
          activeTab: tab.id,
          onSelect: noop,
          onClose: noop,
          readOnly,
        }),
      );
    const editable = html(false);
    expect(editable).toContain('aria-label="Open file"');
    expect(editable).not.toContain("view-mode");
    const narrow = html(true);
    expect(narrow).toContain('role="tab"');
    expect(narrow).toContain(">main.nf</span></button>");
    expect(narrow).not.toContain("Open file");
    expect(narrow).not.toContain("radio");
  });
});

describe("F-605 tab strip", () => {
  it('F-605 UX-20: file tabs carry their path as a title, and the tablist is "Open workflows and files"', () => {
    const html = (path: string) =>
      renderToStaticMarkup(
        TabStripView({
          tabs: [fileTabFor(path)],
          activeTab: fileTabFor(path).id,
          onSelect: noop,
          onClose: noop,
        }),
      );
    const markdown = html("docs/README.md");
    expect(markdown).toContain('aria-label="Open workflows and files"');
    expect(markdown).toContain('title="docs/README.md"');
    expect(html("conf/params.yml")).toContain('title="conf/params.yml"');
  });
});

describe("F-307 workflow tab strip", () => {
  const wf = (workflow: string | null, label: string) =>
    ({
      kind: "workflow",
      id: `main.nf#${workflow ?? ""}`,
      path: "main.nf",
      workflow,
      label,
      mode: "graph",
      readOnly: null,
    }) as const;
  const html = (
    closable: (t: { id: string }) => boolean,
    onClose: (id: string) => void = noop,
  ) => {
    const tabs = [wf(null, "main.nf"), wf("ALIGN", "ALIGN")];
    const element = TabStripView({
      tabs,
      activeTab: tabs[0]?.id ?? null,
      onSelect: noop,
      onClose,
      closable,
    });
    return renderToStaticMarkup(element);
  };

  it("F-307 ADR-0055: a closable workflow tab has aria-keyshortcuts Delete and a close mark; the default workflow's has neither", () => {
    const out = html((t) => t.id !== "main.nf#");
    expect(out.match(/aria-keyshortcuts="Delete"/g)).toHaveLength(1);
    expect(out.match(/workflow-tab-close/g)).toHaveLength(1);
    expect(html(() => false)).not.toContain("Delete");
  });

  it("F-307 ADR-0055: Delete on a closable workflow tab closes it, and on the default workflow's tab does nothing", () => {
    const closed: string[] = [];
    const element = TabStripView({
      tabs: [wf(null, "main.nf"), wf("ALIGN", "ALIGN")],
      activeTab: "main.nf#",
      onSelect: noop,
      onClose: (id) => closed.push(id),
      closable: (t) => t.id !== "main.nf#",
    });
    const find = (node: ReactNode): ((e: unknown) => void) | null => {
      if (node === null || typeof node !== "object") return null;
      if (Array.isArray(node)) {
        for (const n of node) {
          const f = find(n);
          if (f) return f;
        }
        return null;
      }
      const props = (node as ReactElement).props as {
        onKeyDown?: (e: unknown) => void;
        children?: ReactNode;
      };
      return props.onKeyDown ?? find(props.children);
    };
    const onKeyDown = find(element) as (e: unknown) => void;
    const press = (id: string) =>
      onKeyDown({
        key: "Delete",
        target: { id: `workflow-tab-${id}` },
        preventDefault: () => undefined,
      });
    press("main.nf#");
    press("main.nf#ALIGN");
    expect(closed).toEqual(["main.nf#ALIGN"]);
  });

  it("F-713 UX-20 ADR-0106: each tab starts with an icon: the workflow glyph for a workflow, a file glyph for a file", () => {
    const html = renderToStaticMarkup(
      strip([
        {
          kind: "workflow",
          id: "main.nf#",
          path: "main.nf",
          workflow: null,
          label: "main.nf",
          mode: "graph",
          readOnly: null,
        },
        fileTabFor("nextflow.config"),
      ]),
    );
    const tabs = html.split('role="tab"').slice(1);
    expect(tabs[0]).toMatch(
      /<svg[^>]*>.*?M3 4h5v3H3z.*?<\/svg><span class="workflow-tab-label">main\.nf/,
    );
    expect(tabs[1]).toMatch(
      /<svg[^>]*>.*?M4 2h5l3 3v9H4z.*?<\/svg><span class="workflow-tab-label">nextflow\.config/,
    );
  });
});

describe("F-411 tab strip", () => {
  it("F-411 UX-20: the Changes tab has the sync glyph, a close mark and aria-keyshortcuts Delete", () => {
    const html = renderToStaticMarkup(
      TabStripView({
        tabs: [changesTabFor()],
        activeTab: changesTabFor().id,
        onSelect: noop,
        onClose: noop,
      }),
    );
    expect(html).toContain(">Changes</span>");
    expect(html).toContain('aria-keyshortcuts="Delete"');
    expect(html).toContain("workflow-tab-close");
    expect(html).toContain(GLYPH_PATHS.sync);
  });
});
