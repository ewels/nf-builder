// @vitest-environment jsdom
import type { ProjectSummary } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { projectStore } from "../src/project/project-store";
import { schemaStore } from "../src/schema/schema-store";
import InterimPage from "../src/shell/interim-pages";
import { missingPages } from "../src/shell/page-files";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const filesView = vi.hoisted(() => vi.fn());
vi.mock("../src/shell/left-view", async (original) => ({
  ...(await original<typeof import("../src/shell/left-view")>()),
  openFilesView: filesView,
}));

const originals = {
  canvas: canvasStore.getState(),
  project: projectStore().getState(),
  schema: schemaStore.getState(),
};
const openPath = vi.fn(async () => "file" as const);
const openFile = vi.fn(async () => {});
const create = vi.fn(async () => "exists" as const);
const showDialog = vi.fn();
let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  canvasStore.setState({ openPath, openFile });
  projectStore().setState({
    showDialog,
    status: {
      ...INITIAL_STATUS,
      current: { id: "p", name: "p" } as unknown as ProjectMeta,
    },
  });
  schemaStore.setState({ create });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState({
    openPath: originals.canvas.openPath,
    openFile: originals.canvas.openFile,
    summary: null,
  });
  projectStore().setState({
    showDialog: originals.project.showDialog,
    status: INITIAL_STATUS,
  });
  schemaStore.setState({ create: originals.schema.create });
});

type Page = Parameters<typeof InterimPage>[0]["page"];
const summary = (paths: string[]) =>
  ({ files: paths.map((path) => ({ path })) }) as unknown as ProjectSummary;
async function press(page: Page, paths: string[]): Promise<[string, string]> {
  act(() => {
    canvasStore.setState({ summary: summary(paths) });
    root.render(<InterimPage page={page} />);
  });
  const button = host.querySelector("button") as HTMLButtonElement;
  const label = button.textContent ?? "";
  await act(async () => button.click());
  return [host.querySelector("p")?.textContent ?? "", label];
}

describe("interim pages", () => {
  it("F-719 step 1: each interim page opens today's route", async () => {
    expect(await press("params", ["nextflow_schema.json"])).toEqual([
      "The parameters open in a tab on the Workflow page.",
      "Open parameters",
    ]);
    expect(openPath).toHaveBeenLastCalledWith("nextflow_schema.json");
    expect(create).not.toHaveBeenCalled();
    openPath.mockClear();
    expect(await press("params", [])).toEqual([
      "This project has no parameter schema yet.",
      "Create schema",
    ]);
    expect(create).toHaveBeenCalledWith("nextflow_schema.json");
    expect(openPath).toHaveBeenLastCalledWith("nextflow_schema.json");

    expect(await press("samplesheets", ["assets/schema_input.json"])).toEqual([
      "The samplesheet schema opens in a tab on the Workflow page.",
      "Open samplesheet",
    ]);
    expect(openPath).toHaveBeenLastCalledWith("assets/schema_input.json");
    expect(await press("samplesheets", [])).toEqual([
      "This project has no samplesheet schema. That is fine if it doesn't read a samplesheet.",
      "Open files",
    ]);
    expect(filesView).toHaveBeenCalledTimes(1);

    expect(await press("config", ["nextflow.config"])).toEqual([
      "The configuration opens in a tab on the Workflow page.",
      "Open configuration",
    ]);
    expect(openFile).toHaveBeenLastCalledWith("nextflow.config");
    expect(await press("config", [])).toEqual([
      "This project has no nextflow.config.",
      "Open files",
    ]);
    expect(filesView).toHaveBeenCalledTimes(2);

    expect(await press("metro", ["assets/metro_map.mmd"])).toEqual([
      "The metro map opens in a tab on the Workflow page.",
      "Open metro map",
    ]);
    expect(openPath).toHaveBeenLastCalledWith("assets/metro_map.mmd");
    expect(await press("metro", [])).toEqual([
      "This project has no metro map yet.",
      "Add metro map…",
    ]);
    expect(showDialog).toHaveBeenLastCalledWith({ kind: "add-metro" });

    expect(await press("docs", [".github/workflows/docs.yml"])).toEqual([
      "The docs workflow opens in a tab on the Workflow page.",
      "Open docs workflow",
    ]);
    expect(openPath).toHaveBeenLastCalledWith(".github/workflows/docs.yml");
    expect(await press("docs", [])).toEqual([
      "This project doesn't publish a docs site yet.",
      "Add docs publishing…",
    ]);
    expect(showDialog).toHaveBeenLastCalledWith({ kind: "add-docs" });
  });

  it("F-719 step 1: a refused schema creation says why and opens nothing", async () => {
    create.mockResolvedValueOnce({ ok: false, message: "No." } as never);
    await press("params", []);
    expect(openPath).not.toHaveBeenCalled();
  });

  it("F-719 step 1: only Params, Metro map and Docs site are marked while missing", () => {
    expect([...missingPages([])]).toEqual(["params", "metro", "docs"]);
    expect([
      ...missingPages(
        [
          "nextflow_schema.json",
          "assets/metro_map.mmd",
          ".github/workflows/docs.yml",
        ].map((path) => ({ path })),
      ),
    ]).toEqual([]);
  });
});
