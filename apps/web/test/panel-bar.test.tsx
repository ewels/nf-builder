// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { fileTabFor, type WorkflowTab } from "../src/canvas/canvas-store";
import { readOnlyStore } from "../src/read-only/read-only-store";
import { schemaStore } from "../src/schema/schema-store";
import { PanelBar } from "../src/views/panel-bar";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function mount(tab: Parameters<typeof PanelBar>[0]["tab"], mode: string) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <PanelBar tab={tab} mode={mode as "graph" | "preview"} />,
    ),
  );
  return host;
}
const modes = (host: HTMLElement) =>
  [...host.querySelectorAll('[role="radio"]')].map((b) => b.textContent);

const config = {
  ...fileTabFor("nextflow.config"),
  kind: "config",
} as unknown as WorkflowTab;

afterEach(() => readOnlyStore.setState({ readOnly: false }));

describe("F-713 UX-20 UX-27 panel bar", () => {
  it("F-713 UX-27: a config tab's toggle reads Form, Split, Code", () => {
    expect(modes(mount(config, "graph"))).toEqual(["Form", "Split", "Code"]);
  });

  it("F-713 UX-27 FI-30: a Markdown tab's toggle reads Preview, Split, Code, with no Graph", () => {
    const host = mount(
      fileTabFor("README.md") as unknown as WorkflowTab,
      "preview",
    );
    expect(modes(host)).toEqual(["Preview", "Split", "Code"]);
    expect(modes(host)).not.toContain("Graph");
  });

  it("F-713 UX-04 UX-20: read-only, the bar has no toggle", () => {
    readOnlyStore.setState({ readOnly: true });
    expect(mount(config, "graph").querySelector(".panel-bar")).toBeNull();
    expect(
      mount(
        fileTabFor("README.md") as unknown as WorkflowTab,
        "preview",
      ).querySelector(".view-mode-toggle"),
    ).toBeNull();
  });

  it("F-715 step 1 FI-12: a schema tab's bar shows its path in mono and the status badge before the view-mode control", () => {
    const tab = {
      ...fileTabFor("nextflow_schema.json"),
      kind: "schema",
    } as unknown as WorkflowTab;
    schemaStore.setState({
      tabs: {
        "nextflow_schema.json": {
          status: "ready",
          revision: 1,
          message: null,
          selected: null,
          expanded: [],
          focus: null,
          notice: null,
          view: {
            status: "ok",
            mode: "params",
            rows: null,
            link: null,
            samplesheets: {},
            draft: "2020-12",
            form: { groups: [], ungrouped: [] },
            offers: [],
            diagnostics: [],
            ranges: {},
            usedBy: [],
            meta: {},
          },
        },
      },
    });
    const host = mount(tab, "graph");
    const bar = host.querySelector(".panel-bar") as HTMLElement;
    const kids = [...bar.children].map((c) => c.className);
    expect(kids[0]).toContain("panel-bar-path");
    expect(kids[0]).toContain("mono");
    expect(bar.children[0]?.textContent).toBe("nextflow_schema.json");
    expect(kids[1]).toContain("badge-success");
    expect(bar.children[1]?.textContent).toBe("Valid 2020-12");
    expect(kids[2]).toContain("view-mode-toggle");
  });
});
