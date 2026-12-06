// @vitest-environment jsdom
import type { CanvasNodeView } from "@nf-builder/engine";
import { ReactFlowProvider } from "@xyflow/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CardNode,
  ChainToggleContext,
  PillNode,
} from "../src/canvas/canvas-nodes";
import {
  ConnectTargetsContext,
  type TargetStatusMap,
} from "../src/canvas/connect-targets";
import { openHintId } from "../src/canvas/flow-elements";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const view: CanvasNodeView = {
  id: "main.nf#/B@1",
  kind: "call",
  appearance: "process",
  shape: "card",
  title: "B",
  subtitle: "process",
  kindWord: "process",
  note: null,
  badge: null,
  opens: false,
  inputs: [
    { id: "x", label: "x", type: "Path", dataflow: "channel" as const },
    { id: "y", label: "y", type: "Path", dataflow: "channel" as const },
  ],
  outputs: [
    { id: "out", label: "out", type: "Path", dataflow: "channel" as const },
  ],
  ariaLabel: "B",
  x: 0,
  y: 0,
  width: 208,
  height: 100,
  rowHeight: 20,
};

function render(
  targets: TargetStatusMap | null,
  options: { selected?: boolean; opens?: boolean } = {},
): void {
  act(() =>
    root.render(
      <ReactFlowProvider>
        <ConnectTargetsContext.Provider value={targets}>
          <CardNode
            {...({
              selected: options.selected === true,
              data: {
                view: { ...view, opens: options.opens === true },
                portLabels: true,
              },
            } as unknown as Parameters<typeof CardNode>[0])}
          />
        </ConnectTargetsContext.Provider>
      </ReactFlowProvider>,
    ),
  );
}

describe("F-302 canvas nodes", () => {
  it("F-302 UX-25: inputs aren't connection starts and outputs aren't ends; target statuses give the dim classes and titles", () => {
    render(null);
    expect(host.querySelector(".is-target-refused")).toBeNull();
    expect(host.querySelector(".is-dimmed")).toBeNull();
    // handles: target (input) can't start, source (output) can't end
    const inputs = host.querySelectorAll(".react-flow__handle.target");
    const outputs = host.querySelectorAll(".react-flow__handle.source");
    expect(inputs).toHaveLength(2);
    expect(outputs).toHaveLength(1);
    for (const h of inputs)
      expect(h.classList.contains("connectablestart")).toBe(false);
    for (const h of outputs)
      expect(h.classList.contains("connectableend")).toBe(false);

    render(
      new Map([
        [
          view.id,
          new Map([
            ["x", "refused"],
            ["y", "mismatch"],
          ]),
        ],
      ]),
    );
    const handles = [...host.querySelectorAll(".react-flow__handle.target")];
    expect(handles[0]?.classList.contains("is-target-refused")).toBe(true);
    expect(handles[1]?.classList.contains("is-target-mismatch")).toBe(true);
    const rows = host.querySelectorAll(".canvas-port.is-input");
    expect(rows[0]?.classList.contains("is-target-refused")).toBe(true);
    expect(rows[0]?.getAttribute("title")).toMatch(/can't be connected/i);
    expect(rows[1]?.classList.contains("is-target-mismatch")).toBe(true);
    expect(rows[1]?.getAttribute("title")).toMatch(/types/i);
    // one input still accepts a drop, so the card isn't dimmed
    expect(host.querySelector(".canvas-node.is-dimmed")).toBeNull();

    render(
      new Map([
        [
          view.id,
          new Map([
            ["x", "refused"],
            ["y", "refused"],
          ]),
        ],
      ]),
    );
    expect(host.querySelector(".canvas-node.is-dimmed")).not.toBeNull();
    render(
      new Map([
        [
          view.id,
          new Map([
            ["x", "ok"],
            ["y", "ok"],
          ]),
        ],
      ]),
    );
    expect(host.querySelector(".is-target-refused")).toBeNull();
  });

  it("F-307 UX-50 QA-11: a selected workflow call carries a hidden hint that Enter opens it; other nodes and unselected calls carry none", () => {
    const hint = () => host.querySelector(`[id="${openHintId(view.id)}"]`);
    render(null, { selected: true, opens: true });
    expect(hint()?.textContent).toBe("Press Enter again to open this workflow");
    render(null, { selected: false, opens: true });
    expect(hint()).toBeNull();
    render(null, { selected: true, opens: false });
    expect(hint()).toBeNull();
  });
});

describe("F-308 chain nodes", () => {
  const chain: CanvasNodeView = {
    id: "main.nf#/.map@1",
    kind: "chain",
    appearance: "chain",
    shape: "pill",
    title: "map → filter",
    subtitle: null,
    kindWord: "operator",
    note: null,
    badge: null,
    opens: false,
    inputs: [
      { id: "in", label: "in", type: null, dataflow: "unknown" as const },
    ],
    outputs: [
      { id: "out", label: "out", type: null, dataflow: "unknown" as const },
    ],
    ariaLabel: "map → filter",
    x: 0,
    y: 0,
    width: 160,
    height: 32,
    rowHeight: 20,
    steps: [
      { operator: "map", ports: ["in"] },
      { operator: "filter", ports: ["out"] },
    ],
    expanded: false,
  };
  const open: CanvasNodeView = {
    ...chain,
    shape: "card",
    subtitle: "operator chain",
    height: 84,
    expanded: true,
    inputs: [
      {
        id: "in",
        label: "in",
        type: null,
        dataflow: "unknown" as const,
        row: 0,
      },
    ],
    outputs: [
      {
        id: "out",
        label: "out",
        type: null,
        dataflow: "unknown" as const,
        row: 1,
      },
    ],
  };

  function renderChain(
    node: CanvasNodeView,
    toggle: ((id: string) => void) | null,
  ): void {
    const Node = node.shape === "pill" ? PillNode : CardNode;
    act(() =>
      root.render(
        <ReactFlowProvider>
          <ChainToggleContext.Provider value={toggle}>
            <Node
              {...({
                selected: false,
                data: { view: node, portLabels: true },
              } as unknown as Parameters<typeof Node>[0])}
            />
          </ChainToggleContext.Provider>
        </ReactFlowProvider>,
      ),
    );
  }
  const button = () =>
    host.querySelector<HTMLButtonElement>(".canvas-chain-toggle");

  it("F-308 UX-28 QA-10: a chain has a real button that says what it does, and pressing it toggles that chain", () => {
    const toggled: string[] = [];
    renderChain(chain, (id) => toggled.push(id));
    expect(button()?.tagName).toBe("BUTTON");
    expect(button()?.getAttribute("aria-expanded")).toBe("false");
    expect(button()?.getAttribute("aria-label")).toBe("Expand chain");
    act(() => button()?.click());
    expect(toggled).toEqual([chain.id]);
    renderChain(open, (id) => toggled.push(id));
    expect(button()?.getAttribute("aria-expanded")).toBe("true");
    expect(button()?.getAttribute("aria-label")).toBe("Collapse chain");
  });

  it("F-308: the button's keys and clicks stay its own, and it can't start a node drag", () => {
    renderChain(chain, () => {});
    const seen: string[] = [];
    // React listens on the root container; what it stops never reaches above it
    const onKey = () => void seen.push("key");
    const onClick = () => void seen.push("click");
    document.body.addEventListener("keydown", onKey);
    document.body.addEventListener("click", onClick);
    act(() => {
      button()?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
      button()?.click();
    });
    document.body.removeEventListener("keydown", onKey);
    document.body.removeEventListener("click", onClick);
    expect(seen).toEqual([]);
    expect(button()?.classList.contains("nodrag")).toBe(true);
  });

  it("F-308: a node with no toggle (read by a canvas that offers none) and a non-chain have no button", () => {
    renderChain(chain, null);
    expect(button()).toBeNull();
    render(null);
    expect(button()).toBeNull();
  });

  it("F-308 UX-28: an expanded chain lists its steps as rows, and a handle sits on its step's row", () => {
    renderChain(open, () => {});
    const rows = [...host.querySelectorAll(".canvas-step")].map(
      (r) => r.textContent,
    );
    expect(rows).toEqual(["map", "filter"]);
    expect(host.querySelector(".canvas-port-row")).toBeNull();
    const top = (selector: string) =>
      (host.querySelector(selector) as HTMLElement).style.top;
    // header 38, rows 20: the first row's centre is 48, the second's 68
    expect(top(".react-flow__handle.target")).toBe("48px");
    expect(top(".react-flow__handle.source")).toBe("68px");
  });
});

describe("F-708 node strip and handle shapes", () => {
  function renderView(
    node: CanvasNodeView,
    Node: typeof CardNode | typeof PillNode = CardNode,
  ): void {
    act(() =>
      root.render(
        <ReactFlowProvider>
          <Node
            {...({
              selected: false,
              data: { view: node, portLabels: true },
            } as unknown as Parameters<typeof Node>[0])}
          />
        </ReactFlowProvider>,
      ),
    );
  }

  it("F-713 ADR-0103 UX-21: kind word, name, note and badge in one strip", () => {
    renderView({
      ...view,
      kindWord: "module",
      note: "nf-core/fastqc",
      badge: "typed",
    });
    const strip = host.querySelector(".canvas-node-strip");
    expect(strip?.querySelector("[data-glyph] svg")).not.toBeNull();
    expect(strip?.querySelector(".canvas-node-kind")?.textContent).toBe(
      "module",
    );
    const note = strip?.querySelector(".canvas-node-subtitle");
    expect(note?.textContent).toBe("nf-core");
    expect(note?.getAttribute("title")).toBe("nf-core/fastqc");
    expect(strip?.querySelector(".canvas-node-title")?.textContent).toBe("B");
    const badge = strip?.querySelector(".canvas-badge");
    expect(badge?.textContent).toBe("typed");
    expect(badge?.classList.contains("badge-neutral")).toBe(true);
  });

  it("F-708 UX-21: a node without a note has no note element, and the card carries its kind class", () => {
    renderView(view);
    expect(host.querySelector(".canvas-node-subtitle")).toBeNull();
    const card = host.querySelector(".canvas-node");
    expect(card?.classList.contains("kind-process")).toBe(true);
    expect(card?.classList.contains("is-process")).toBe(true);
  });

  it("F-708 UX-22: each appearance maps to its design kind class", () => {
    const rows: [CanvasNodeView["appearance"], string][] = [
      ["agent", "process"],
      ["module", "process"],
      ["workflow", "workflow"],
      ["factory", "factory"],
      ["params", "param"],
      ["output", "output"],
      ["code", "code"],
      ["unparsed", "code"],
    ];
    for (const [appearance, kind] of rows) {
      renderView({ ...view, appearance });
      expect(
        host.querySelector(".canvas-node")?.classList.contains(`kind-${kind}`),
        appearance,
      ).toBe(true);
    }
  });

  it("F-708 UX-24 QA-12: a handle's class follows its port's dataflow, beside the connection target classes", () => {
    renderView({
      ...view,
      inputs: [
        { id: "x", label: "x", type: "Path", dataflow: "value" },
        { id: "y", label: "y", type: null, dataflow: "plain" },
      ],
      outputs: [{ id: "out", label: "out", type: "Path", dataflow: "channel" }],
    });
    const inputs = [...host.querySelectorAll(".react-flow__handle.target")];
    expect(inputs[0]?.classList.contains("is-value")).toBe(true);
    expect(inputs[1]?.classList.contains("is-plain")).toBe(true);
    expect(
      host
        .querySelector(".react-flow__handle.source")
        ?.classList.contains("is-channel"),
    ).toBe(true);
    act(() =>
      root.render(
        <ReactFlowProvider>
          <ConnectTargetsContext.Provider
            value={new Map([[view.id, new Map([["x", "refused"]])]])}
          >
            <CardNode
              {...({
                selected: false,
                data: {
                  view: {
                    ...view,
                    inputs: [
                      { id: "x", label: "x", type: null, dataflow: "value" },
                    ],
                  },
                  portLabels: true,
                },
              } as unknown as Parameters<typeof CardNode>[0])}
            />
          </ConnectTargetsContext.Provider>
        </ReactFlowProvider>,
      ),
    );
    const handle = host.querySelector(".react-flow__handle.target");
    expect(handle?.classList.contains("is-value")).toBe(true);
    expect(handle?.classList.contains("is-target-refused")).toBe(true);
  });

  it("F-708 UX-21: a pill shows its kind word before its name", () => {
    renderView(
      {
        ...view,
        shape: "pill",
        appearance: "take",
        kindWord: "take",
        title: "reads",
        subtitle: "take",
      },
      PillNode,
    );
    expect(host.querySelector(".canvas-pill-prefix")?.textContent).toBe("take");
    expect(host.querySelector(".canvas-node-title")?.textContent).toBe("reads");
    expect(
      host.querySelector(".canvas-node")?.classList.contains("kind-code"),
    ).toBe(true);
  });
});
