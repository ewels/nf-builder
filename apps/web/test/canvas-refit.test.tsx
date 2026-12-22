// @vitest-environment jsdom
import type { Projection } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TabViewport } from "../src/canvas/canvas-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const flow = vi.hoisted(() => {
  const size = { width: 800, height: 600 };
  const fits = vi.fn(() => Promise.resolve(true));
  const moveEnd: { current?: (event: null, v: unknown) => void } = {};
  const api = {
    fitView: fits,
    setViewport: fits,
    getNode: () => undefined,
    getNodes: () => [],
    getZoom: () => 1,
    setCenter: () => Promise.resolve(true),
    screenToFlowPosition: (p: { x: number; y: number }) => p,
    zoomIn: () => Promise.resolve(true),
    zoomOut: () => Promise.resolve(true),
  };
  return { size, fits, moveEnd, api };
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
      viewportStore: { getState: () => flow.size },
    }),
    ReactFlow: ({
      onMoveEnd,
    }: {
      onMoveEnd: (event: null, v: unknown) => void;
    }) => {
      flow.moveEnd.current = onMoveEnd;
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
  flow.fits.mockClear();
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

const onViewportChange = vi.fn();
const mount = async (viewport: TabViewport) => {
  const none = () => {};
  await act(async () =>
    root.render(
      <WorkflowCanvas
        tab="main.nf"
        refit={true}
        onPaletteDrop={none}
        onOperatorDrop={none}
        selectedEdge={null}
        onSelectEdge={none}
        expanded={new Set<string>()}
        onToggleChain={none}
        readOnly={false}
        projection={projection}
        portLabels={true}
        onPortLabelsChange={none}
        selected={null}
        onSelect={none}
        selection={[]}
        onSelectNodes={none}
        focus={null}
        viewport={viewport}
        onViewportChange={onViewportChange}
        positions={{}}
        notices={[]}
        onMove={none}
        onPlace={none}
        mismatches={new Map<string, string>()}
        onConnectionTargets={async () => null}
        onConnect={none}
        onPortDropPlan={async () => null}
        onPortDrop={none}
        onConnectChoices={async () => null}
        onConnectChoose={none}
        onDisconnect={none}
        onOpenCallee={none}
        clipboardNodes={0}
        onCopy={none}
        onDelete={none}
        onPaste={none}
      />,
    ),
  );
  expect(
    host
      .querySelector("[data-canvas-state]")
      ?.getAttribute("data-canvas-state"),
  ).toBe("ready");
};

const at = { x: 5, y: 6, zoom: 0.7 };

describe("F-719 F-319 UX-27: a canvas that comes back", () => {
  it("F-719 UX-27: a fitted viewport is fitted again when the canvas size changed", async () => {
    await mount({ ...at, user: false, size: { width: 1000, height: 600 } });
    expect(flow.fits).toHaveBeenCalledTimes(1);
  });

  it("F-719 UX-27: a fitted viewport is restored as it was at the same size", async () => {
    await mount({ ...at, user: false, size: { width: 800, height: 600 } });
    expect(flow.fits).not.toHaveBeenCalled();
  });

  it("F-719 UX-27: the user's viewport is restored at any size", async () => {
    await mount({ ...at, user: true, size: { width: 1000, height: 400 } });
    expect(flow.fits).not.toHaveBeenCalled();
  });

  it("F-719 UX-27: a viewport is reported with the canvas size", async () => {
    await mount({ ...at, user: true });
    act(() => flow.moveEnd.current?.(null, at));
    expect(onViewportChange).toHaveBeenLastCalledWith(at, true, {
      width: 800,
      height: 600,
    });
  });
});
