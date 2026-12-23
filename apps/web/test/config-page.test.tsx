// @vitest-environment jsdom
// The Configuration page (F-720, ADR 0132): the project's config files, the form of the one shown, and its details.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { configStore } from "../src/config/config-store";
import { problemsStore } from "../src/problems/problems-store";
import { ConfigPage } from "../src/shell/config-page";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = vi.hoisted(() => ({
  revision: 1,
  views: [] as string[],
}));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({
    configSchema: async () => ({ scopes: [], forms: {}, pluginsKey: "" }),
    configView: async (path: string) => {
      project.views.push(path);
      return { revision: project.revision, view: { path, items: [] } };
    },
  }),
}));
// the form and the editor load lazily and are tested on their own
vi.mock("../src/config/config-pane", () => ({
  ConfigPane: ({ path }: { path: string }) => (
    <section data-config-form={path}>
      <button type="button" key={path} data-add-scope>
        Add scope…
      </button>
    </section>
  ),
}));

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
const registry = problemsStore.getState().registry;
beforeEach(() => {
  project.views = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  problemsStore.setState({ registry });
  configStore.setState({ tabs: {}, schema: null });
  pageStore.getState().reset();
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
async function show(paths: string[]): Promise<void> {
  act(() =>
    canvasStore.setState({
      summary: {
        revision: ++project.revision,
        version: "26.10",
        workflows: [],
        files: paths.map((path) => ({ path })),
      } as never,
    }),
  );
  act(() => root.render(<ConfigPage />));
  await settle();
}
const text = (selector: string) => host.querySelector(selector)?.textContent;
const radios = () =>
  [...host.querySelectorAll('[role="radio"]')].map((r) => r.textContent);
const list = () => host.querySelector('nav[aria-label="Config files"]');
const entries = () => [...(list()?.querySelectorAll("button") ?? [])];
const form = () =>
  host.querySelector("[data-config-form]")?.getAttribute("data-config-form") ??
  null;
const details = () => host.querySelector('aside[aria-label="Details"]');
const createButton = () =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent === "Create nextflow.config",
  );

describe("F-720 Configuration page", () => {
  it("F-720 FI-01 ADR-0132: with one config file, its form, view modes and details, and no list", async () => {
    await show(["main.nf", "nextflow.config"]);
    expect(text("h2#page-title")).toBe("Configuration");
    expect(text(".page-path")).toBe("nextflow.config");
    expect(host.querySelector(".page-bar .badge")).toBeNull();
    expect(radios()).toEqual(["Form", "Split", "Code"]);
    expect(list()).toBeNull();
    expect(form()).toBe("nextflow.config");
    expect(details()?.textContent).toContain(
      "Select an option to see its description",
    );
    // the page watches the file it shows
    expect(project.views).toEqual(["nextflow.config"]);
    expect(canvasStore.getState().tabs).toEqual([]);
  });

  it("F-720 FI-05 ADR-0132: several files are listed root first then by path; a pick shows it and keeps the focus", async () => {
    await show(["conf/b.config", "nextflow.config", "conf/a.config"]);
    expect(entries().map((b) => b.textContent)).toEqual([
      "nextflow.config",
      "conf/a.config",
      "conf/b.config",
    ]);
    expect(entries()[0]?.getAttribute("aria-current")).toBe("true");
    const second = entries()[1] as HTMLButtonElement;
    second.focus();
    act(() => second.click());
    await settle();
    expect(pageStore.getState().files.config).toBe("conf/a.config");
    expect(second.getAttribute("aria-current")).toBe("true");
    expect(entries()[0]?.hasAttribute("aria-current")).toBe(false);
    expect(text(".page-path")).toBe("conf/a.config");
    expect(form()).toBe("conf/a.config");
    expect(project.views).toContain("conf/a.config");
    expect(document.activeElement).toBe(second);
  });

  it("F-720 QA-11 ADR-0132: when the file shown goes and another takes its place, the focus goes to the title", async () => {
    pageStore.getState().openFile("config", "conf/a.config");
    await show(["nextflow.config", "conf/a.config"]);
    const add = host.querySelector("[data-add-scope]") as HTMLButtonElement;
    add.focus();
    // undo removes the file
    await show(["nextflow.config"]);
    expect(form()).toBe("nextflow.config");
    expect(document.activeElement?.id).toBe("page-title");
  });

  it("F-720 FI-22 ADR-0132: a registry module's config is listed only while it is shown", async () => {
    problemsStore.setState({
      registry: [{ path: "modules/nf-core/x" }] as never,
    });
    const paths = [
      "nextflow.config",
      "conf/a.config",
      "modules/nf-core/x/nextflow.config",
    ];
    await show(paths);
    expect(entries().map((b) => b.textContent)).toEqual([
      "nextflow.config",
      "conf/a.config",
    ]);
    act(() =>
      pageStore
        .getState()
        .openFile("config", "modules/nf-core/x/nextflow.config"),
    );
    await settle();
    expect(entries().map((b) => b.textContent)).toEqual([
      "nextflow.config",
      "conf/a.config",
      "modules/nf-core/x/nextflow.config",
    ]);
  });

  it("F-720 UX-27 ADR-0127: a config file first shown opens in the last chosen mode", async () => {
    canvasStore.setState({ preferredMode: "split" });
    await show(["nextflow.config"]);
    expect(
      host.querySelector('[role="radio"][aria-checked="true"]')?.textContent,
    ).toBe("Split");
  });

  it("F-720 FI-01 AR-23: with no nextflow.config the page offers Create, one createFile, which opens in Form", async () => {
    const apply = vi.fn(async () => ({ ok: true }) as never);
    canvasStore.setState({ apply, preferredMode: "code" });
    await show(["main.nf"]);
    expect(text(".page-path")).toBe("nextflow.config");
    expect(text(".page-bar .badge")).toBe("Not created yet");
    expect(radios()).toEqual([]);
    expect(list()).toBeNull();
    expect(details()).toBeNull();
    expect(text(".page-missing h3")).toBe("Set how this pipeline runs");
    expect(text(".page-missing h3 + p")).toBe(
      "nextflow.config sets resources, containers, profiles and the pipeline's name and version.",
    );
    expect(text(".page-hint")).toBe(
      "Adds an empty nextflow.config. You can undo this.",
    );
    expect(project.views).toEqual([]);
    await act(async () => createButton()?.click());
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(
      { kind: "createFile", path: "nextflow.config" },
      canvasStore.getState().session,
    );
    expect(pageStore.getState().modes["nextflow.config"]).toBe("graph");
  });

  it("F-720 QA-10: a refused creation is said in an alert and the button stays", async () => {
    canvasStore.setState({
      apply: async () =>
        ({ ok: false, code: "invalid", message: "No room." }) as never,
    });
    await show(["main.nf"]);
    await act(async () => createButton()?.click());
    expect(text('[role="alert"]')).toBe("No room.");
    expect(createButton()?.disabled).toBe(false);
  });

  it("F-720 FI-05: a missing root is listed beside the other config files, so Create stays reachable", async () => {
    await show(["conf/a.config"]);
    expect(entries().map((b) => b.getAttribute("data-path"))).toEqual([
      "nextflow.config",
      "conf/a.config",
    ]);
    expect(entries()[0]?.textContent).toContain("not created yet");
    expect(createButton()).toBeDefined();
    await act(async () => entries()[1]?.click());
    await settle();
    expect(form()).toBe("conf/a.config");
    expect(createButton()).toBeUndefined();
    await act(async () => entries()[0]?.click());
    expect(createButton()).toBeDefined();
  });
});
