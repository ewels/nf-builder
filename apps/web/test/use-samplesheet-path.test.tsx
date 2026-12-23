// @vitest-environment jsdom
import type { JSX } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { schemaStore } from "../src/schema/schema-store";
import {
  type SamplesheetTarget,
  useSamplesheetTarget,
} from "../src/schema/use-samplesheet-path";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = vi.hoisted(() => ({
  revision: 1,
  links: {} as Record<string, string>,
  sheets: [] as string[],
  status: "ok",
}));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({
    schemaView: async () => ({
      revision: project.revision,
      view: {
        status: project.status,
        mode: "params",
        samplesheets: project.links,
        form: {
          groups: [],
          ungrouped: Object.keys(project.links).map((name) => ({ name })),
        },
        offers: [],
        link: null,
      },
    }),
    schemaKind: async (path: string) => ({
      revision: project.revision,
      kind: project.sheets.includes(path) ? "rows" : null,
    }),
  }),
}));

const SCHEMA = "nextflow_schema.json";
const DEFAULT = "assets/schema_input.json";
const FUBAR = "assets/schema_fubar.json";

let root: Root;
let host: HTMLElement;
let target: SamplesheetTarget;
function Harness(): JSX.Element {
  target = useSamplesheetTarget();
  return <p />;
}
const initial = canvasStore.getState();
beforeEach(() => {
  project.links = {};
  project.sheets = [];
  project.status = "ok";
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

/** Lets the schema store's scheduled pull and the resolution settle. */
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
async function mount(paths: string[]): Promise<void> {
  await at(paths);
  act(() => root.render(<Harness />));
  await settle();
}

describe("samplesheet page target", () => {
  it("F-720 FI-13 ADR-0132: none without a samplesheet schema, and nothing is chosen", async () => {
    await mount(["main.nf"]);
    expect(target).toEqual({ status: "none" });
    expect(pageStore.getState().files.samplesheets).toBeNull();
  });

  it("F-720 FI-13: the file a param links, recorded as the page's file", async () => {
    project.links = { reads: FUBAR };
    project.sheets = [FUBAR, DEFAULT];
    await mount([SCHEMA, FUBAR, DEFAULT]);
    expect(target).toEqual({ status: "ready", path: FUBAR });
    expect(pageStore.getState().files.samplesheets).toBe(FUBAR);
  });

  it("F-720 FI-13: a linked file that isn't there is missing, with its param", async () => {
    project.links = { reads: FUBAR };
    await mount([SCHEMA]);
    expect(target).toEqual({ status: "missing", path: FUBAR, param: "reads" });
    await at([SCHEMA, FUBAR]);
    expect(target).toEqual({ status: "ready", path: FUBAR });
  });

  it("F-720 FI-13: with no link, assets/schema_input.json when it is one", async () => {
    project.sheets = [DEFAULT];
    await mount([DEFAULT]);
    expect(target).toEqual({ status: "ready", path: DEFAULT });
  });

  it("F-720 ADR-0132: the file opened from elsewhere is shown, while it is still a samplesheet schema", async () => {
    project.links = { reads: FUBAR };
    project.sheets = [FUBAR, DEFAULT];
    pageStore.getState().openFile("samplesheets", DEFAULT);
    await mount([SCHEMA, FUBAR, DEFAULT]);
    expect(target).toEqual({ status: "ready", path: DEFAULT });
    // its content changed into something else
    project.sheets = [FUBAR];
    await at([SCHEMA, FUBAR, DEFAULT]);
    expect(target).toEqual({ status: "ready", path: FUBAR });
  });

  it("F-720 FI-13: a parameter schema that can't be read is not the same as no samplesheet", async () => {
    project.status = "invalid-json";
    await mount([SCHEMA]);
    expect(target).toEqual({ status: "unreadable" });
    expect(pageStore.getState().files.samplesheets).toBeNull();
  });

  it("F-720 FI-13: with a parameter schema that can't be read, assets/schema_input.json still opens", async () => {
    project.status = "invalid-json";
    project.sheets = [DEFAULT];
    await mount([SCHEMA, DEFAULT]);
    expect(target).toEqual({ status: "ready", path: DEFAULT });
  });

  it("F-720 FI-13: the sheet already shown stays when the parameter schema can't be read", async () => {
    project.links = { reads: FUBAR };
    project.sheets = [FUBAR];
    await mount([SCHEMA, FUBAR]);
    project.status = "invalid-json";
    await at([SCHEMA, FUBAR]);
    expect(target).toEqual({ status: "ready", path: FUBAR });
  });
});
