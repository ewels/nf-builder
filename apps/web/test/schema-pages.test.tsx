// @vitest-environment jsdom
// The Parameters page (F-720, ADR 0132); the Samplesheets page has samplesheets-page.test.tsx.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
// loaded up front, so the page's lazy import resolves within a test's ticks
import "../src/schema/params-missing";
import { schemaStore } from "../src/schema/schema-store";
import { pageStore } from "../src/shell/page-store";
import { ParamsPage } from "../src/shell/params-page";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = vi.hoisted(() => ({
  revision: 1,
  status: "ok",
  fails: false,
}));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({
    schemaView: async (path: string) => {
      if (project.fails) throw new Error("The engine stopped.");
      return {
        revision: project.revision,
        view: {
          status: project.status,
          draft: "2020-12",
          mode: path === "nextflow_schema.json" ? "params" : "rows",
          form: { groups: [], ungrouped: [] },
          rows: { columns: [] },
          link: null,
          samplesheets: {},
          offers: [],
          diagnostics: [],
          ranges: {},
          usedBy: [],
          meta: {},
        },
      };
    },
    formAt: async () => ({ ok: false, message: "" }),
  }),
}));
// the form and the editor load lazily and are tested on their own
vi.mock("../src/schema/schema-pane", () => ({
  SchemaPane: ({ path }: { path: string }) => (
    <section data-schema-form={path}>
      <button type="button" key={path} data-add-column>
        Add column
      </button>
    </section>
  ),
}));

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
beforeEach(() => {
  project.status = "ok";
  project.fails = false;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  schemaStore.setState({ tabs: {} });
  pageStore.getState().reset();
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
async function at(paths: string[]): Promise<void> {
  act(() =>
    canvasStore.setState({
      summary: {
        revision: ++project.revision,
        workflows: [],
        files: paths.map((path) => ({ path })),
      } as never,
    }),
  );
  await settle();
}
const text = (selector: string) => host.querySelector(selector)?.textContent;
const radios = () =>
  [...host.querySelectorAll('[role="radio"]')].map((r) => r.textContent);

describe("parameters page", () => {
  it("F-720 step 1 UX-27 FI-12: the bar has the path in mono, the status badge and Form, Split and Code over the schema's form", async () => {
    await at(["nextflow_schema.json"]);
    await act(async () => root.render(<ParamsPage />));
    await settle();
    expect(text("#page-title")).toBe("Parameters");
    const path = host.querySelector(".page-path");
    expect(path?.textContent).toBe("nextflow_schema.json");
    expect(path?.className).toContain("mono");
    const badge = host.querySelector(".page-bar .badge");
    expect(badge?.textContent).toBe("Valid 2020-12");
    expect(badge?.className).toContain("badge-success");
    expect(radios()).toEqual(["Form", "Split", "Code"]);
    expect(
      host.querySelector('[data-schema-form="nextflow_schema.json"]'),
    ).not.toBeNull();
  });

  it("F-720 step 2 FI-10: without the file, a schema view that fails says why instead of loading for ever", async () => {
    project.fails = true;
    await at([]);
    await act(async () => root.render(<ParamsPage />));
    await settle();
    expect(text('[role="alert"]')).toBe("The engine stopped.");
    expect(host.textContent).not.toContain("Loading");
  });

  it("F-720 step 2 ADR-0132: without the file it says not created yet, has no view modes, and changes in place when the file appears", async () => {
    await at([]);
    await act(async () => root.render(<ParamsPage />));
    await settle();
    expect(text(".page-bar .badge")).toBe("Not created yet");
    expect(radios()).toEqual([]);
    await at(["nextflow_schema.json"]);
    expect(radios()).toEqual(["Form", "Split", "Code"]);
    // the focus was on nothing: it goes to the title
    expect(document.activeElement?.id).toBe("page-title");
  });
});
