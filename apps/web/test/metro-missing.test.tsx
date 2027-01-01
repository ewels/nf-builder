// @vitest-environment jsdom
// The Metro map page with no map (F-720, ADR 0132, FI-50): the title, the README option and Add metro map.
import type { MetroPreview } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MetroMissing from "../src/metro/metro-missing";
import { projectStore } from "../src/project/project-store";
import { pageStore } from "../src/shell/page-store";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({
  preview: {} as Record<string, unknown>,
}));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ metroPreview: async () => engine.preview }),
}));

let root: Root;
let host: HTMLElement;
const addMetroMap = projectStore().getState().addMetroMap;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  projectStore().setState({ addMetroMap, status: INITIAL_STATUS });
  pageStore.getState().reset();
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
async function show(over: Partial<MetroPreview> = {}) {
  engine.preview = {
    revision: 1,
    current: null,
    generated: "map\n",
    stations: 3,
    title: "rnaseq",
    ...over,
  };
  const add = vi.fn(async () => undefined);
  projectStore().setState({
    addMetroMap: add,
    status: {
      ...INITIAL_STATUS,
      current: { id: "p", name: "My project" } as ProjectMeta,
    },
  });
  await act(async () => root.render(<MetroMissing />));
  await flush();
  return add;
}
const title = () =>
  host.querySelector('input[type="text"]') as HTMLInputElement;
const readme = () =>
  host.querySelector('input[type="checkbox"]') as HTMLInputElement;
const button = () => host.querySelector("button") as HTMLButtonElement;
const type = (value: string) =>
  act(async () => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    set?.call(title(), value);
    title().dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("metro map page with no map", () => {
  it('F-720 step 3 FI-50: what a map is, a Title prefilled from manifest.name, "Show it in the README" on, "Build from workflow"; the add gets title and readme', async () => {
    const add = await show();
    expect(host.querySelector("h3")?.textContent).toBe(
      "Draw this pipeline as a metro map",
    );
    expect(host.textContent).toContain(
      "Stations are the calls in the entry workflow. The map doesn't change by itself: you edit it, and it lists what differs from the workflow.",
    );
    expect(
      host.querySelector('a[href="https://github.com/seqeralabs/nf-metro"]')
        ?.textContent,
    ).toBe("About nf-metro");
    expect(title().value).toBe("rnaseq");
    expect(host.textContent).toContain("Show it in the README");
    expect(readme().checked).toBe(true);
    expect(host.textContent).toContain(
      "Adds assets/metro_map.mmd and an SVG drawing.",
    );
    expect(button().textContent).toBe("Build from workflow");
    pageStore.getState().setMode("assets/metro_map.mmd", "code");
    await act(async () => button().click());
    expect(add).toHaveBeenCalledWith({ title: "rnaseq", readme: true });
    // the new map opens as Map
    expect(pageStore.getState().modes["assets/metro_map.mmd"]).toBe("graph");
  });

  it("F-720 step 3 FI-50: an edited Title and the README switched off reach the add", async () => {
    const add = await show();
    await type("Mine");
    await act(async () => readme().click());
    await act(async () => button().click());
    expect(add).toHaveBeenCalledWith({ title: "Mine", readme: false });
  });

  it("F-720 step 3 FI-50: with no manifest.name the Title starts from the project's name", async () => {
    await show({ title: null });
    expect(title().value).toBe("My project");
  });

  it("F-720 step 3: with no entry workflow it says so and the button is disabled", async () => {
    await show({ generated: null });
    expect(host.textContent).toContain(
      "The project has no entry workflow to draw.",
    );
    expect(button().disabled).toBe(true);
  });

  it("F-720 step 3: a refused add shows the reason and can be tried again", async () => {
    await show();
    act(() =>
      projectStore().setState({
        addMetroMap: vi.fn(async () => {
          throw new Error("No room.");
        }),
      }),
    );
    await act(async () => button().click());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("No room.");
    expect(button().disabled).toBe(false);
  });
});
