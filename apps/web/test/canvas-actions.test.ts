import type { GraphNode } from "@nf-builder/engine";
import { describe, expect, it, vi } from "vitest";
import {
  actionsFor,
  type CanvasActionState,
  editReason,
  nodeFacts,
} from "../src/canvas/canvas-actions";

function state(over: Partial<CanvasActionState> = {}): CanvasActionState {
  const run = {
    edit: vi.fn(),
    code: vi.fn(),
    connect: vi.fn(),
    openCallee: vi.fn(),
    copy: vi.fn(),
    remove: vi.fn(),
    layoutSelected: vi.fn(),
    disconnect: vi.fn(),
    paste: vi.fn(),
    layoutAll: vi.fn(),
    fit: vi.fn(),
    toggleChain: vi.fn(),
  };
  return {
    readOnly: false,
    apple: false,
    selection: ["a"],
    node: (id) =>
      id === "wf"
        ? {
            opens: true,
            editReason: "Open a workflow from its node.",
            copyReason: null,
            outputs: 1,
            chain: null,
          }
        : id === "take"
          ? {
              opens: false,
              editReason: null,
              copyReason: "x can't be copied: takes belong to their workflow.",
              outputs: 0,
              chain: null,
            }
          : {
              opens: false,
              editReason: null,
              copyReason: null,
              outputs: 1,
              chain: null,
            },
    clipboardNodes: 0,
    run,
    ...over,
  };
}
const ids = (items: readonly { id: string }[]) => items.map((i) => i.id);

describe("F-315 canvas actions", () => {
  it("F-315 UX-26: Copy is enabled on factory, chain and code nodes and disabled with the reason on take, emit, params and output nodes", () => {
    const copy = (id: string) =>
      actionsFor({ kind: "node", id }, state()).find((a) => a.id === "copy");
    expect(copy("a")?.disabled ?? null).toBeNull();
    expect(copy("take")?.disabled).toBe(
      "x can't be copied: takes belong to their workflow.",
    );
    // read-only: the menu still lists Copy, with the same reason
    expect(
      actionsFor({ kind: "node", id: "take" }, state({ readOnly: true })).find(
        (a) => a.id === "copy",
      )?.disabled,
    ).toBe("x can't be copied: takes belong to their workflow.");
  });
});

describe("F-315 node facts", () => {
  it("F-315 UX-26: the menu built from real take, emit, params, output and chain nodes disables Copy only on the first four", () => {
    const base = { inputs: [], outputs: [], guards: [] };
    const nodes = [
      { ...base, id: "t", kind: "take", label: "reads", name: "reads" },
      { ...base, id: "e", kind: "emit", label: "out", name: "out" },
      { ...base, id: "p", kind: "params", label: "params" },
      { ...base, id: "o", kind: "output", label: "output" },
      { ...base, id: "c", kind: "chain", label: ".map", steps: [] },
    ] as never as Parameters<typeof nodeFacts>[0][];
    const menu = (id: string) => {
      const found = nodes.find((n) => n.id === id);
      return actionsFor(
        { kind: "node", id },
        state({ node: () => (found ? nodeFacts(found, false) : undefined) }),
      ).find((a) => a.id === "copy");
    };
    for (const id of ["t", "e", "p", "o"])
      expect(menu(id)?.disabled, id).toMatch(/can't be copied/);
    expect(menu("t")?.disabled).toContain("reads");
    expect(menu("c")?.disabled ?? null).toBeNull();
  });
});

describe("F-319 canvas actions", () => {
  it("F-319 UX-26: node, edge and pane action lists", () => {
    expect(ids(actionsFor({ kind: "node", id: "a" }, state()))).toEqual([
      "edit",
      "code",
      "connect",
      "copy",
      "layout-selected",
      "delete",
    ]);
    expect(ids(actionsFor({ kind: "node", id: "wf" }, state()))).toEqual([
      "edit",
      "code",
      "connect",
      "open-workflow",
      "copy",
      "layout-selected",
      "delete",
    ]);
    expect(ids(actionsFor({ kind: "edge", id: "e" }, state()))).toEqual([
      "disconnect",
    ]);
    const pane = actionsFor(
      { kind: "pane" },
      state({ clipboardNodes: 3, selection: [] }),
    );
    expect(ids(pane)).toEqual(["paste", "layout-all", "fit"]);
    expect(pane[0]?.label).toBe("Paste 3 nodes");
    expect(pane[0]?.disabled ?? null).toBeNull();
  });

  it("F-319 UX-26: each action runs the handler the keys and the details header use", () => {
    const s = state({ clipboardNodes: 1 });
    const node = actionsFor({ kind: "node", id: "wf" }, s);
    for (const id of ["edit", "code", "open-workflow", "copy", "delete"])
      node.find((a) => a.id === id)?.run();
    // Edit is disabled for a workflow: only the enabled handlers ran through run()
    expect(s.run.openCallee).toHaveBeenCalledWith("wf");
    expect(s.run.copy).toHaveBeenCalledOnce();
    expect(s.run.remove).toHaveBeenCalledOnce();
    actionsFor({ kind: "edge", id: "e" }, s)[0]?.run();
    expect(s.run.disconnect).toHaveBeenCalledWith("e");
    const pane = actionsFor({ kind: "pane" }, s);
    expect(pane[0]?.label).toBe("Paste 1 node");
    pane[0]?.run();
    pane[2]?.run();
    expect(s.run.paste).toHaveBeenCalledOnce();
    expect(s.run.fit).toHaveBeenCalledOnce();
  });

  it("F-319 UX-26: paste is disabled with a reason while nothing is copied; auto-layout selected needs two nodes", () => {
    const pane = actionsFor({ kind: "pane" }, state());
    expect(pane[0]).toMatchObject({
      label: "Paste",
      disabled: "Nothing has been copied yet.",
    });
    const one = actionsFor({ kind: "node", id: "a" }, state());
    expect(one.find((a) => a.id === "layout-selected")?.disabled).toBe(
      "Select two or more nodes.",
    );
    const two = actionsFor(
      { kind: "node", id: "a" },
      state({ selection: ["a", "b"] }),
    );
    expect(
      two.find((a) => a.id === "layout-selected")?.disabled ?? null,
    ).toBeNull();
  });

  it("F-319 UX-26: read-only shows only Open workflow, Copy and Fit view", () => {
    const ro = state({ readOnly: true });
    expect(ids(actionsFor({ kind: "node", id: "a" }, ro))).toEqual(["copy"]);
    expect(ids(actionsFor({ kind: "node", id: "wf" }, ro))).toEqual([
      "open-workflow",
      "copy",
    ]);
    expect(ids(actionsFor({ kind: "edge", id: "e" }, ro))).toEqual([]);
    expect(ids(actionsFor({ kind: "pane" }, ro))).toEqual(["fit"]);
  });

  it("F-319 UX-26 UX-40: Edit and Code are disabled with the popupTarget reason", () => {
    const s = state({
      node: () => ({
        opens: false,
        editReason: "Code nodes have no Configure form yet.",
        copyReason: null,
        outputs: 1,
        chain: null,
      }),
    });
    const items = actionsFor({ kind: "node", id: "p" }, s);
    for (const id of ["edit", "code"]) {
      const item = items.find((a) => a.id === id);
      expect(item?.disabled).toBe("Code nodes have no Configure form yet.");
    }
  });
});

describe("F-308 chain actions", () => {
  const chain = (expanded: boolean) =>
    state({
      node: () => ({
        opens: false,
        editReason: null,
        copyReason: null,
        outputs: 1,
        chain: expanded ? "expanded" : "collapsed",
      }),
    });
  const toggle = (s: CanvasActionState) =>
    actionsFor({ kind: "node", id: "c" }, s).find(
      (a) => a.id === "toggle-chain",
    );

  it("F-308 UX-28: Expand chain and Collapse chain appear on chain nodes, also in read-only", () => {
    expect(toggle(chain(false))?.label).toBe("Expand chain");
    expect(toggle(chain(true))?.label).toBe("Collapse chain");
    const readOnly = { ...chain(false), readOnly: true };
    expect(toggle(readOnly)?.label).toBe("Expand chain");
    expect(toggle(readOnly)?.disabled ?? null).toBeNull();
    expect(ids(actionsFor({ kind: "node", id: "c" }, readOnly))).toEqual([
      "toggle-chain",
      "copy",
    ]);
  });

  it("F-308 UX-28: the item runs the toggle for the node, and other nodes have none", () => {
    const s = chain(false);
    toggle(s)?.run();
    expect(s.run.toggleChain).toHaveBeenCalledWith("c");
    expect(
      actionsFor({ kind: "node", id: "a" }, state()).some(
        (a) => a.id === "toggle-chain",
      ),
    ).toBe(false);
  });

  it("F-308 UX-28: nodeFacts marks a chain with whether it is expanded", () => {
    const base = { inputs: [], outputs: [], guards: [] };
    const node = {
      ...base,
      id: "c",
      kind: "chain",
      label: ".map",
      steps: [],
    } as never as Parameters<typeof nodeFacts>[0];
    expect(nodeFacts(node, false, true).chain).toBe("expanded");
    expect(nodeFacts(node, false).chain).toBe("collapsed");
    const call = {
      ...base,
      id: "a",
      kind: "code",
      label: "x",
      text: "x",
    } as never as Parameters<typeof nodeFacts>[0];
    expect(nodeFacts(call, false).chain).toBeNull();
  });
});

describe("F-316 canvas actions", () => {
  const call = (callee: object) =>
    ({
      id: "n",
      kind: "call",
      label: "X",
      callee: { name: "ALIGN", status: "modelled", path: "a.nf", ...callee },
      inputs: [],
      outputs: [],
    }) as unknown as GraphNode;

  it("F-316 UX-32: Edit is available on a named workflow call, still not on unresolved ones", () => {
    expect(editReason(call({ kind: "workflow", typed: true }))).toBeNull();
    expect(editReason(call({ kind: "workflow", typed: false }))).toBeNull();
    expect(editReason(call({ kind: "process", typed: true }))).toBeNull();
    expect(
      editReason(call({ kind: "workflow", status: "unresolved", path: null })),
    ).toBe("ALIGN isn't found in the project.");
    expect(
      nodeFacts(call({ kind: "workflow", typed: true }), true),
    ).toMatchObject({
      opens: true,
      editReason: null,
    });
  });
});

describe("F-305 edit reasons", () => {
  const shape = (id: string) => ({
    id,
    label: "x",
    inputs: [],
    outputs: [],
    range: { start: 0, end: 0, line: 1, column: 1, endLine: 1, endColumn: 1 },
    guards: [],
  });

  it("F-305 UX-32: Edit is enabled for params, output, chain and factory nodes and stays disabled with a reason for a code node", () => {
    const nodes: GraphNode[] = [
      { ...shape("main.nf#/:params"), kind: "params" },
      { ...shape("main.nf#/:output"), kind: "output" },
      { ...shape("main.nf#/ch"), kind: "chain", steps: [] },
      {
        ...shape("main.nf#/f"),
        kind: "factory",
        namespace: "channel",
        factory: "of",
      },
    ];
    for (const node of nodes) expect(editReason(node)).toBeNull();
    expect(
      editReason({ ...shape("main.nf#/:code@1"), kind: "code", text: "x" }),
    ).toBe("Code nodes have no Configure form yet.");
  });
});

describe("F-506 registry call actions", () => {
  const registry = [
    { path: "modules/nf-core/fastqc", module: "nf-core/fastqc" },
  ];
  const call = (path: string) =>
    ({
      id: "main.nf#/FASTQC@1",
      kind: "call",
      label: "FASTQC",
      inputs: [],
      outputs: [],
      guards: [],
      callee: {
        name: "FASTQC",
        path,
        status: "modelled",
        kind: "process",
        typed: false,
        module: "nf-core/fastqc",
        declared: null,
      },
    }) as never as GraphNode;

  it("F-506 FI-22: Edit and Code are disabled on a registry call with the reason, and not on a local one", () => {
    const registryCall = call("modules/nf-core/fastqc/main.nf");
    expect(editReason(registryCall, registry)).toBe(
      "nf-core/fastqc is a registry module, so it is read-only. Make a local copy to edit it.",
    );
    expect(editReason(registryCall)).toBeNull();
    expect(
      editReason(call("modules/local/fastqc/main.nf"), registry),
    ).toBeNull();
    const facts = nodeFacts(registryCall, false, false, registry);
    expect(facts.editReason).toContain("registry module");
    const items = actionsFor(
      { kind: "node", id: "n" },
      state({ node: () => facts }),
    );
    for (const id of ["edit", "code"])
      expect(items.find((a) => a.id === id)?.disabled).toBe(facts.editReason);
  });
});

describe("F-701 Connect action", () => {
  it("F-701 QA-11: Connect… on nodes with outputs, disabled with a reason without, absent read-only", () => {
    const connect = (id: string, over: Partial<CanvasActionState> = {}) =>
      actionsFor({ kind: "node", id }, state(over)).find(
        (a) => a.id === "connect",
      );
    expect(connect("a")?.label).toBe("Connect…");
    expect(connect("a")?.disabled ?? null).toBeNull();
    expect(connect("take")?.disabled).toBe("This node has no outputs.");
    expect(connect("a", { readOnly: true })).toBeUndefined();
    const run = vi.fn();
    connect("a", { run: { ...state().run, connect: run } })?.run();
    expect(run).toHaveBeenCalledWith("a");
  });
});

describe("F-713 canvas action groups, icons and keys", () => {
  const summary = (
    items: readonly import("../src/ui/context-menu").MenuAction[],
  ) => items.map((a) => [a.id, a.group, a.icon, a.shortcut, a.danger === true]);

  it("F-713 UX-26: groups, icons and keys per item", () => {
    expect(summary(actionsFor({ kind: "node", id: "wf" }, state()))).toEqual([
      ["edit", "edit", "edit", "Enter", false],
      ["code", "edit", "code", undefined, false],
      ["connect", "edit", "connect", undefined, false],
      ["open-workflow", "edit", "open", undefined, false],
      ["copy", "clipboard", "copy", "Ctrl C", false],
      ["layout-selected", "clipboard", "layout", "L", false],
      ["delete", "delete", "trash", "Delete", true],
    ]);
    expect(summary(actionsFor({ kind: "edge", id: "e" }, state()))).toEqual([
      ["disconnect", undefined, "disconnect", "Delete", false],
    ]);
    expect(
      summary(actionsFor({ kind: "pane" }, state({ clipboardNodes: 1 }))),
    ).toEqual([
      ["paste", "paste", "paste", "Ctrl V", false],
      ["layout-all", "view", "layout", "L", false],
      ["fit", "view", "fit", "F", false],
    ]);
  });

  it("F-713 UX-26: Copy shows ⌘ C on Apple platforms, and a chain's toggle has the chain icon in the first group", () => {
    const copy = actionsFor(
      { kind: "node", id: "a" },
      state({ apple: true }),
    ).find((a) => a.id === "copy");
    expect(copy?.shortcut).toBe("⌘ C");
    const chain = actionsFor(
      { kind: "node", id: "c" },
      state({
        node: () => ({
          opens: false,
          editReason: null,
          copyReason: null,
          outputs: 1,
          chain: "collapsed",
        }),
      }),
    ).find((a) => a.id === "toggle-chain");
    expect([chain?.group, chain?.icon]).toEqual(["edit", "chain"]);
    // the read-only menu keeps Copy and its icon
    expect(
      actionsFor({ kind: "pane" }, state({ readOnly: true })).map(
        (a) => a.icon,
      ),
    ).toEqual(["fit"]);
  });
});
