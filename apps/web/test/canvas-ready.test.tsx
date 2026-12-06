// @vitest-environment jsdom
import type { Projection } from "@nf-builder/engine";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TabViewport } from "../src/canvas/canvas-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// React Flow 13.0.2 only queues a fit; a later change of the `fitView` prop cancels the queue, so the
// promise never settles. The fake models exactly that.
const flow = vi.hoisted(() => {
  const pending: Array<() => void> = [];
  const api = {
    fitView: () =>
      new Promise<boolean>((resolve) => {
        pending.push(() => resolve(true));
      }),
    getNode: () => undefined,
    getNodes: () => [],
    setViewport: () => Promise.resolve(true),
    getZoom: () => 1,
    setCenter: () => Promise.resolve(true),
    screenToFlowPosition: (p: { x: number; y: number }) => p,
    zoomIn: () => Promise.resolve(true),
    zoomOut: () => Promise.resolve(true),
  };
  return { pending, api };
});
vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: unknown }) => children,
    useNodesInitialized: () => true,
    useConnection: () => false,
    useReactFlow: () => flow.api,
    useReactFlowStoreApi: () => ({
      viewportStore: { getState: () => ({ width: 800, height: 600 }) },
    }),
    ReactFlow: ({ fitView }: { fitView?: boolean }) => {
      // the store updater: a changed prop drops the queued fit
      // biome-ignore lint/correctness/useExhaustiveDependencies: the prop is the trigger
      useEffect(
        () => () => {
          flow.pending.length = 0;
        },
        [fitView],
      );
      return null;
    },
  };
});

const { default: WorkflowCanvas } = await import(
  "../src/canvas/workflow-canvas"
);

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  flow.pending.length = 0;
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
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const projection = {
  workflow: { path: "main.nf", name: null },
  nodes: [],
  edges: [],
  statements: [],
} as unknown as Projection;

function props(viewport: TabViewport | undefined) {
  const none = () => {};
  return {
    tab: "main.nf",
    refit: true,
    onPaletteDrop: none,
    onOperatorDrop: none,
    selectedEdge: null,
    onSelectEdge: none,
    expanded: new Set<string>(),
    onToggleChain: none,
    readOnly: false,
    projection,
    portLabels: true,
    onPortLabelsChange: none,
    selected: null,
    onSelect: none,
    selection: [],
    onSelectNodes: none,
    focus: null,
    viewport,
    onViewportChange: none,
    positions: {},
    notices: [],
    onMove: none,
    onPlace: none,
    mismatches: new Map<string, string>(),
    onConnectionTargets: async () => null,
    onConnect: none,
    onPortDropPlan: async () => null,
    onPortDrop: none,
    onConnectChoices: async () => null,
    onConnectChoose: none,
    onDisconnect: none,
    onOpenCallee: none,
    clipboardNodes: 0,
    onCopy: none,
    onDelete: none,
    onPaste: none,
  };
}

describe("canvas readiness", () => {
  it("F-207 ADR-0008: the canvas reaches ready although the viewport is stored while the first fit is queued", async () => {
    act(() => root.render(<WorkflowCanvas {...props(undefined)} />));
    // the move-end of the first fit stores the viewport and the host renders again with it
    act(() =>
      root.render(
        <WorkflowCanvas {...props({ x: 0, y: 0, zoom: 1, user: false })} />,
      ),
    );
    await act(async () => {
      for (const run of flow.pending.splice(0)) run();
    });
    expect(
      host
        .querySelector("[data-canvas-state]")
        ?.getAttribute("data-canvas-state"),
    ).toBe("ready");
  });
});
