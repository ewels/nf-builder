import { queryTerms } from "@nf-builder/engine";
import { createRegistrySearch, type RegistryIndex } from "@nf-builder/sources";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PALETTE_MIME } from "../src/palette/palette-drag";
import { PalettePanel } from "../src/palette/palette-panel";
import {
  RegistryModuleRowView,
  RegistryPluginRow,
} from "../src/registry/registry-lists";
import {
  RegistrySectionView,
  registryPrompt,
} from "../src/registry/registry-section";
import type { RegistryState } from "../src/registry/registry-store";

const NOW = new Date("2026-11-22T05:00:00Z");
const noop = () => undefined;

const module = (n: number) => ({
  name: `nf-core/tool${String(n).padStart(4, "0")}`,
  version: "1.0.0",
  kind: "process" as const,
  component: null,
  typed: false,
  description: `Tool ${n}`,
  keywords: [],
});

const indexOf = (
  overrides: Partial<RegistryIndex> = {},
  modules = 3,
): RegistryIndex => ({
  source: "snapshot",
  asOf: "2026-11-22T00:00:00.000Z",
  snapshotAt: "2026-11-22T00:00:00.000Z",
  language: "26.10",
  nextflow: "26.10.7",
  modules: Array.from({ length: modules }, (_, i) => module(i)),
  plugins: [
    {
      id: "nf-schema",
      version: "2.0.0",
      requires: null,
      summary: "Schema validation",
      provider: null,
      projectUrl: null,
    } as RegistryIndex["plugins"][number],
  ],
  liveFailure: null,
  ...overrides,
});

const ready = (index: RegistryIndex, refreshing = false): RegistryState => ({
  status: "ready",
  index,
  refreshing,
  refreshFailure: null,
});

const render = (state: RegistryState, query = "") => {
  const index = state.status === "ready" ? state.index : null;
  const matches = index ? createRegistrySearch(index)(queryTerms(query)) : null;
  return renderToStaticMarkup(
    <RegistrySectionView
      state={state}
      now={NOW}
      query={query}
      matches={matches}
      onRefresh={noop}
    />,
  );
};

const typedModule = (
  name: string,
  over: Partial<RegistryIndex["modules"][number]> = {},
): RegistryIndex["modules"][number] => ({
  name,
  version: "1.0.0",
  kind: "process",
  component: null,
  typed: false,
  description: `About ${name}`,
  keywords: [],
  ...over,
});

describe("registry section", () => {
  it("F-713 step 3 UX-14: a snapshot index shows the Registry heading, 'Type to search modules and plugins. Snapshot from 22 Nov 2026.' and a Refresh registry data button described by that line", () => {
    const html = render(ready(indexOf()));
    expect(html).toMatch(/<h2[^>]*>Registry<\/h2>/);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toMatch(
      new RegExp(
        `<p[^>]*id="${describedBy}"[^>]*><span aria-live="polite">Type to search 3 modules and 1 plugin\\. Snapshot from 22 Nov 2026\\.</span></p>`,
      ),
    );
    expect(html).not.toContain("updated");
  });

  it("F-713 step 3 UX-14: a live index says 'Live from registry.nextflow.io.'", () => {
    const html = render(
      ready(indexOf({ source: "live", asOf: "2026-11-22T05:00:00.000Z" })),
    );
    expect(html).toContain(
      "Type to search 3 modules and 1 plugin. Live from registry.nextflow.io.",
    );
  });

  it("F-502 UX-14 ADR-0009: the ticking age is outside the live region, so only the source name and state messages are announced", () => {
    const html = render(ready(indexOf()));
    expect(html).not.toMatch(/<p[^>]*aria-live/);
    expect(html).not.toMatch(/aria-live="polite"[^>]*>[^<]*updated/);
    expect(html).not.toContain(" ago");
    expect(render({ status: "loading" })).toContain(
      '<span aria-live="polite">Loading registry modules…</span>',
    );
  });

  it("F-502 UX-14: while refreshing the refresh button is disabled and aria-busy, otherwise enabled and not busy", () => {
    const busy = render(ready(indexOf(), true));
    expect(busy).toMatch(/<button[^>]*aria-busy="true"[^>]*disabled=""/);
    const idle = render(ready(indexOf()));
    expect(idle).toMatch(/<button[^>]*aria-busy="false"/);
    expect(idle).not.toMatch(/<button[^>]*disabled/);
  });

  it("F-502 IO-30: timeout and http failures show their messages", () => {
    const cases = [
      [
        "timeout",
        "Couldn&#x27;t load registry modules. Check your connection, then refresh.",
      ],
      ["http", "The registry snapshot couldn&#x27;t be read."],
    ] as const;
    for (const [code, message] of cases) {
      const html = render({
        status: "failed",
        failure: { code, message: "x" },
        refreshing: false,
      });
      expect(html).toContain(message);
    }
  });

  it("F-502 step 1 IO-30: after a live failure the section says the live registry couldn't be reached", () => {
    const html = render(
      ready(
        indexOf({
          liveFailure: { code: "network", message: "Failed to fetch" },
        }),
      ),
    );
    expect(html).toContain("The live registry couldn&#x27;t be reached.");
  });

  it("F-502 IO-30 ADR-0035: unavailable, network and invalid failures each show their message and keep the refresh button", () => {
    const cases = [
      ["unavailable", "No registry snapshot is available on this site."],
      [
        "network",
        "Couldn&#x27;t load registry modules. Check your connection, then refresh.",
      ],
      ["invalid", "The registry snapshot couldn&#x27;t be read."],
    ] as const;
    for (const [code, message] of cases) {
      const html = render({
        status: "failed",
        failure: { code, message: "x" },
        refreshing: false,
      });
      expect(html).toContain(message);
      expect(html).toContain('aria-label="Refresh registry data"');
    }
  });

  it("F-503 UX-14: modules render under namespace headings with counts, with short labels, data-name holding the full name, and a hidden process or workflow word", () => {
    const html = render(
      ready(
        indexOf({
          modules: [
            typedModule("cellgeni/anndata/concat"),
            typedModule("nf-core/bam_applybqsr", { kind: "workflow" }),
            typedModule("nf-core/samtools/merge"),
          ],
        }),
      ),
      "about",
    );
    expect(html).toMatch(/<h4[^>]*><span[^>]*registry-group-label/);
    expect(html).not.toContain("aria-expanded");
    expect(html.indexOf("nf-core")).toBeLessThan(html.indexOf("cellgeni"));
    expect(html).toMatch(/nf-core<\/span><span[^>]*>2<\/span>/);
    expect(html).toContain('data-name="nf-core/samtools/merge"');
    expect(html).toMatch(
      /<span class="registry-item-label">samtools\/merge<\/span>/,
    );
    expect(html).toMatch(/visually-hidden">workflow</);
    expect(html).toMatch(/visually-hidden">process</);
    expect(html).toContain('title="nf-core/samtools/merge · About');
  });

  it("F-503 UX-14: only typed modules with a version carry the typed tag", () => {
    const html = render(
      ready(
        indexOf({
          modules: [
            typedModule("nf-core/a", { typed: true }),
            typedModule("nf-core/b", { typed: null }),
            typedModule("nf-core/c", { typed: true, version: null }),
          ],
        }),
      ),
      "about",
    );
    expect(html.match(/registry-badge-typed/g)?.length).toBe(1);
    expect(html).toMatch(
      /data-name="nf-core\/a".*?registry-badge-typed.*?data-name="nf-core\/b"/,
    );
  });

  it("F-503 step 2 UX-14: with 250 modules in one namespace, 100 rows render, followed by a Show 100 more (of 250) button", () => {
    const html = render(ready(indexOf({}, 250)), "tool");
    expect(html.match(/data-name="nf-core\//g)?.length).toBe(100);
    expect(html).toMatch(/<button[^>]*>Show 100 more \(of 250\)<\/button>/);
  });

  it("F-503 UX-14: the last window's button counts what is left, with en-GB separators", () => {
    const html = render(ready(indexOf({}, 2500)), "tool");
    expect(html).toMatch(/>Show 100 more \(of 2,500\)</);
    const last = render(ready(indexOf({}, 130)), "tool");
    expect(last).toMatch(/>Show 30 more \(of 130\)</);
  });

  it("F-503 UX-11: while searching, matching modules and plugins render with every group open; no matches give the plain note and no role=status", () => {
    const index = indexOf({
      modules: [typedModule("nf-core/fastqc"), typedModule("other/hello")],
    });
    const html = render(ready(index), "fastqc");
    expect(html).toContain('data-name="nf-core/fastqc"');
    expect(html).not.toContain("other/hello");
    expect(html).toContain("Registry");
    const plugin = render(ready(index), "schema valid");
    expect(plugin).toContain('data-name="nf-schema"');
    const none = render(ready(index), "zzzz");
    expect(none).toContain("No modules or plugins match “zzzz”");
    expect(none).not.toContain("registry-item");
  });

  it("F-503 UX-14: registry rows use no palette-item class and the section has no role=status", () => {
    expect(render(ready(indexOf({}, 300)), "schema")).toContain("nf-schema");
    const html = render(ready(indexOf({}, 300)), "tool");
    expect(html).toContain("registry-item");
    expect(html).not.toContain("palette-item");
    expect(html).not.toContain('role="status"');
  });

  it("F-318 UX-14: with no query the section says 'Type to search 300 modules and 1 plugin', links registry.nextflow.io and lists no rows", () => {
    const html = render(ready(indexOf({}, 300)));
    expect(html).toContain("Type to search 300 modules and 1 plugin");
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/registry\.nextflow\.io"[^>]*rel="noopener noreferrer"[^>]*>Browse registry\.nextflow\.io<\/a>/,
    );
    expect(html).not.toContain("registry-item");
    expect(html).not.toContain("Show 100 more");
  });

  it("F-318 UX-14: a query shows 100 results then 'Show 100 more (of 2,500)'", () => {
    const html = render(ready(indexOf({}, 2500)), "tool");
    expect(html.match(/data-name="nf-core\//g)?.length).toBe(100);
    expect(html).toContain("Show 100 more (of 2,500)");
  });

  it("F-502 UX-14: loading and refreshing states say so", () => {
    expect(render({ status: "loading" })).toContain(
      "Loading registry modules…",
    );
    expect(render(ready(indexOf(), true))).toContain("Refreshing…");
  });

  it("F-204 F-502: before the store loads, PalettePanel still renders statically", () => {
    const html = renderToStaticMarkup(<PalettePanel languageVersion="26.10" />);
    expect(html).toMatch(/role="status"[^>]*>.*Loading components…/);
    expect(html).toContain("registry.nextflow.io");
    expect(html).toContain("Loading registry modules…");
  });
});

describe("F-714 registry copy", () => {
  it('F-714 step 4 UX-14: with no query the line reads "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026." (and "1 module and 1 plugin")', () => {
    const plugins = Array.from({ length: 96 }, (_, i) => ({
      id: `plugin-${i}`,
      version: "1.0.0",
      requires: null,
      summary: "",
      provider: null,
      projectUrl: null,
    })) as unknown as RegistryIndex["plugins"];
    const big = indexOf({ asOf: "2026-12-03T00:00:00.000Z", plugins }, 2330);
    expect(registryPrompt(big)).toBe(
      "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026.",
    );
    expect(render(ready(big))).toContain(
      "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026.",
    );
    expect(registryPrompt(indexOf({}, 1))).toBe(
      "Type to search 1 module and 1 plugin. Snapshot from 22 Nov 2026.",
    );
    expect(registryPrompt(indexOf({ source: "live" }, 2))).toBe(
      "Type to search 2 modules and 1 plugin. Live from registry.nextflow.io.",
    );
  });

  it("F-714 step 4 UX-14 QA-10: with no match the section shows a status holding the search tile, No modules or plugins match “fastqx” and the hint", () => {
    const html = render(ready(indexOf()), "fastqx");
    const status =
      /<div role="status">(<div class="state state-empty">.*?)<\/div><\/div>/.exec(
        html,
      )?.[1] ?? "";
    expect(status).toContain('class="state-tile"');
    expect(status).toContain('width="20"');
    expect(status).toContain(
      '<h3 class="state-title">No modules or plugins match “fastqx”</h3>',
    );
    expect(status).toContain("Check the spelling, or search by tool name.");
    expect(html).not.toContain("registry-item");
  });
});

describe("F-505 registry plugin rows", () => {
  const index = indexOf();
  const view = (extra: {
    declared?: ReadonlySet<string>;
    readOnly?: boolean;
    onAddPlugin?: (id: string) => void;
  }) =>
    renderToStaticMarkup(
      <RegistrySectionView
        state={ready(index)}
        now={NOW}
        query="schema"
        matches={createRegistrySearch(index)(queryTerms("schema"))}
        onRefresh={noop}
        {...extra}
      />,
    );
  const find = (node: ReactNode, type: string): ReactElement | null => {
    if (!isValidElement(node)) return null;
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.type === type) return el;
    for (const child of [el.props.children].flat()) {
      const hit = find(child as ReactNode, type);
      if (hit) return hit;
    }
    return null;
  };

  it("F-505 QA-11 UX-15: a registry plugin row is a draggable button described by its summary; Enter calls addPlugin", () => {
    const html = view({});
    expect(html).toMatch(
      /<li[^>]*class="registry-item"[^>]*data-name="nf-schema"/,
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*draggable="true"/);
    const describedBy =
      /<button[^>]*draggable="true"[^>]*aria-describedby="([^"]+)"/.exec(
        html,
      )?.[1];
    expect(describedBy).toBeDefined();
    expect(html).toContain(
      `<span id="${describedBy}" class="visually-hidden">Schema validation</span>`,
    );
    expect(html).not.toContain("added");
    const calls: string[] = [];
    const row = RegistryPluginRow({
      id: "nf-schema",
      summary: "Schema validation",
      added: false,
      readOnly: false,
      onAdd: (id) => void calls.push(id),
    });
    const button = find(row, "button") as ReactElement<{
      onClick: () => void;
      onDragStart: (e: unknown) => void;
    }>;
    // a native button: Enter and Space click it; there is no key handler that could add twice
    expect(button.props).not.toHaveProperty("onKeyDown");
    button.props.onClick();
    expect(calls).toEqual(["nf-schema"]);
    const data: Record<string, string> = {};
    button.props.onDragStart({
      dataTransfer: {
        setData: (k: string, v: string) => {
          data[k] = v;
        },
        effectAllowed: "",
      },
      preventDefault: noop,
    });
    expect(data).toEqual({ [PALETTE_MIME]: "registry-plugin:nf-schema" });
  });

  it("F-505 QA-12: a declared plugin's row says added in text", () => {
    expect(view({ declared: new Set(["nf-schema"]) })).toMatch(
      /<span class="registry-badge-added">added<\/span>/,
    );
  });

  it("F-505 UX-04: in read-only the row is aria-disabled, not draggable, and adds nothing", () => {
    const html = view({ readOnly: true });
    expect(html).toMatch(/<button[^>]*aria-disabled="true"/);
    expect(html).not.toContain('draggable="true"');
    const calls: string[] = [];
    const row = RegistryPluginRow({
      id: "nf-schema",
      summary: "s",
      added: false,
      readOnly: true,
      onAdd: (id) => void calls.push(id),
    });
    const button = find(row, "button") as ReactElement<{
      onClick: () => void;
      onDragStart: (e: unknown) => void;
    }>;
    button.props.onClick();
    let prevented = false;
    button.props.onDragStart({
      dataTransfer: { setData: noop },
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(calls).toEqual([]);
    expect(prevented).toBe(true);
  });
});

describe("F-504 registry module rows", () => {
  const find = (node: ReactNode, type: string): ReactElement | null => {
    if (!isValidElement(node)) return null;
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.type === type) return el;
    for (const child of [el.props.children].flat()) {
      const hit = find(child as ReactNode, type);
      if (hit) return hit;
    }
    return null;
  };
  const fastqc = typedModule("nf-core/fastqc", {
    component: "FASTQC",
    description: "Quality control for reads",
  });
  const rowOf = (
    module: RegistryIndex["modules"][number],
    inserted: string[] = [],
    reads: string[] = [],
    ports: string | null = null,
  ) =>
    RegistryModuleRowView({
      module,
      descriptionId: "row-desc",
      ports,
      onRead: () => void reads.push("read"),
      onInsert: (name) => void inserted.push(name),
    });
  const button = (row: ReactElement) =>
    find(row, "button") as ReactElement<{
      onClick: () => void;
      onFocus: () => void;
      onDragStart: (e: unknown) => void;
    }>;

  it("F-504 QA-11 UX-14: module rows are focusable buttons, draggable with PALETTE_MIME registry:<name>, described by description and ports", () => {
    const html = renderToStaticMarkup(
      rowOf(
        fastqc,
        [],
        [],
        "Inputs: (meta, reads). Outputs: html (meta, *.html).",
      ),
    );
    expect(html).toMatch(
      /<li[^>]*class="registry-item"[^>]*data-name="nf-core\/fastqc"/,
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*draggable="true"/);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(
      `<span id="${describedBy}" class="visually-hidden">Quality control for reads Inputs: (meta, reads). Outputs: html (meta, *.html).</span>`,
    );
    const b = button(rowOf(fastqc));
    const data: Record<string, string> = {};
    b.props.onDragStart({
      dataTransfer: {
        setData: (k: string, v: string) => {
          data[k] = v;
        },
        effectAllowed: "",
      },
      preventDefault: noop,
    });
    expect(data).toEqual({ [PALETTE_MIME]: "registry:nf-core/fastqc" });
  });

  it("F-504 QA-11: Enter inserts (a native button click) and focus reads the ports once", () => {
    const inserted: string[] = [];
    const reads: string[] = [];
    const b = button(rowOf(fastqc, inserted, reads));
    b.props.onFocus();
    b.props.onClick();
    expect(inserted).toEqual(["nf-core/fastqc"]);
    expect(reads).toEqual(["read"]);
    expect(b.props).not.toHaveProperty("onKeyDown");
  });

  it("F-504: live-only rows are aria-disabled, say why and insert nothing", () => {
    for (const [over, text] of [
      [{ version: null }, "only in the live registry"],
      [
        { component: null },
        "doesn&#x27;t say which name nf-core/fastqc defines",
      ],
    ] as const) {
      const row = rowOf({ ...fastqc, ...over });
      const html = renderToStaticMarkup(row);
      expect(html).toMatch(/<button[^>]*aria-disabled="true"/);
      expect(html).not.toContain('draggable="true"');
      expect(html).toContain(text);
      const inserted: string[] = [];
      const b = button(rowOf({ ...fastqc, ...over }, inserted));
      b.props.onClick();
      let prevented = false;
      b.props.onDragStart({
        dataTransfer: { setData: noop, effectAllowed: "" },
        preventDefault: () => {
          prevented = true;
        },
      });
      expect(inserted).toEqual([]);
      expect(prevented).toBe(true);
    }
  });
});
