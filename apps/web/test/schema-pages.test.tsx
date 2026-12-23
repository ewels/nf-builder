// @vitest-environment jsdom
// The Parameters and Samplesheets pages (F-720, ADR 0132).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
// loaded up front, so the page's lazy import resolves within a test's ticks
import "../src/schema/params-missing";
import { schemaStore } from "../src/schema/schema-store";
import { pageStore } from "../src/shell/page-store";
import { ParamsPage } from "../src/shell/params-page";
import { SamplesheetsPage } from "../src/shell/samplesheets-page";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = vi.hoisted(() => ({
  revision: 1,
  links: {} as Record<string, string>,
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
          samplesheets: project.links,
          offers: [],
          diagnostics: [],
          ranges: {},
          usedBy: [],
          meta: {},
        },
      };
    },
    schemaKind: async (path: string) => ({
      revision: project.revision,
      kind: path.startsWith("assets/") ? "rows" : null,
    }),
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
  project.links = {};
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

describe("samplesheets page", () => {
  it("F-720 FI-13: with none it says that's fine, with no form and no button", async () => {
    await at(["main.nf"]);
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    expect(text("#page-title")).toBe("Samplesheets");
    expect(text(".page-bar .badge")).toBe("None");
    expect(text("h3")).toBe("No samplesheets in this pipeline");
    expect(text(".page-missing p")).toBe(
      "That's fine if it doesn't read one. If it does, a schema checks the samplesheet's columns before the run starts.",
    );
    expect(host.querySelector(".page-body button")).toBeNull();
    expect(host.querySelector("form, input")).toBeNull();
  });

  it("F-720 FI-13: with one it shows its path, badge, view modes and rows", async () => {
    await at(["assets/schema_input.json"]);
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    expect(text(".page-path")).toBe("assets/schema_input.json");
    expect(text(".page-bar .badge")).toBe("Valid 2020-12");
    expect(radios()).toEqual(["Form", "Split", "Code"]);
    expect(
      host.querySelector('[data-schema-form="assets/schema_input.json"]'),
    ).not.toBeNull();
  });

  it("F-720 FI-13: a linked file that isn't there names the param and the path", async () => {
    project.links = { reads: "assets/schema_reads.json" };
    await at(["nextflow_schema.json"]);
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    expect(text("h3")).toBe("Samplesheet schema not found");
    expect(text(".page-missing p")).toBe(
      "--reads names assets/schema_reads.json, which isn't in this project.",
    );
    expect(radios()).toEqual([]);
  });

  it("F-720 FI-13: with a parameter schema that can't be read it says so, not that there are none, and leads to Params", async () => {
    project.status = "invalid-json";
    await at(["nextflow_schema.json"]);
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    expect(text("h3")).toBe("The parameter schema can't be read");
    expect(host.textContent).not.toContain("No samplesheets");
    const open = host.querySelector(".page-body button") as HTMLButtonElement;
    expect(open.textContent).toBe("Open Params");
    act(() => open.click());
    expect(pageStore.getState().page).toBe("params");
  });

  it("F-720 QA-11 ADR-0132: when the sheet shown goes and another takes its place, the focus goes to the title", async () => {
    pageStore.getState().openFile("samplesheets", "assets/schema_a.json");
    await at(["assets/schema_a.json", "assets/schema_input.json"]);
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    (host.querySelector("[data-add-column]") as HTMLButtonElement).focus();
    await at(["assets/schema_input.json"]);
    expect(text(".page-path")).toBe("assets/schema_input.json");
    expect(document.activeElement?.id).toBe("page-title");
  });
});
