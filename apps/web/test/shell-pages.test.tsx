// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../src/app-shell";
import { canvasStore, tabFor } from "../src/canvas/canvas-store";
import { openPopup } from "../src/popup/popup-store";
import { readOnlyStore } from "../src/read-only/read-only-store";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// there is no worker here: every engine call stays pending
vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () =>
    new Proxy(
      {},
      {
        get: (_target, name) =>
          name === "then" ? undefined : () => new Promise<never>(() => {}),
      },
    ),
}));

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const main = {
  path: "main.nf",
  name: null,
  modelled: true,
  typed: true,
  range,
};

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
const initial = canvasStore.getState();
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  readOnlyStore.setState({ readOnly: false });
  pageStore.getState().reset();
  vi.unstubAllGlobals();
});

/** A project is open on a typed workflow's tab; its canvas stays unprojected. */
const show = () => {
  const tab = tabFor(main);
  canvasStore.setState({
    summary: { workflows: [main], files: [] } as never,
    tabs: [tab],
    activeTab: tab.id,
    content: {
      status: "ready",
      revision: 1,
      positions: {},
      refit: true,
      notice: null,
      projection: { workflow: main, nodes: [], edges: [], statements: [] },
    },
  });
  act(() => root.render(<AppShell />));
};
const footer = () => host.querySelector("footer")?.textContent ?? "";
const rail = () => host.querySelector('nav[aria-label="Project"]');

describe("F-719 shell pages", () => {
  it("F-719 UX-03: node and channel counts and the types hint show on Workflow only", () => {
    pageStore.getState().open("settings");
    show();
    expect(footer()).not.toContain("node");
    expect(footer()).not.toContain("channel");
    expect(footer()).not.toContain("nextflow.enable.types");
    act(() => pageStore.getState().open("workflow"));
    expect(footer()).toContain("0 nodes");
    expect(footer()).toContain("0 channels");
    expect(footer()).toContain("nextflow.enable.types");
  });

  it("F-719 UX-04: read-only has no rail", () => {
    show();
    expect(rail()).not.toBeNull();
    act(() => readOnlyStore.setState({ readOnly: true }));
    expect(rail()).toBeNull();
  });

  it("F-719 ADR-0131: openPopup from another page shows Workflow", async () => {
    pageStore.getState().open("settings");
    // no such tab: nothing loads, only the page changes
    await openPopup({ tab: "none", node: "none", opener: null });
    expect(pageStore.getState().page).toBe("workflow");
  });
});
