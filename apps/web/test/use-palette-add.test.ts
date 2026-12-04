import { describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import {
  paletteAdd,
  paletteDropOperator,
} from "../src/palette/use-palette-add";
import { toastStore } from "../src/ui/toast-store";

const shown = () => toastStore.getState().toasts.map((t) => t.text);

describe("F-301 palette add message", () => {
  it("F-301 F-319 QA-11: the same message said twice in a row is one toast whose text changes, so it is announced again", async () => {
    const item = { key: "config:plugins", label: "plugins" };
    await paletteAdd(item, null);
    const first = shown();
    await paletteAdd(item, null);
    const second = shown();
    expect(first).toEqual(["plugins can't be added from the palette yet."]);
    expect(second).toHaveLength(1);
    expect(second[0]).not.toBe(first[0]);
    expect(second[0]?.trim()).toBe(first[0]);
    await paletteAdd(item, null);
    expect(shown()[0]).not.toBe(second[0]);
  });

  it("F-308 UX-15 QA-11: Enter on an operator with no selected edge toasts the hint and changes nothing", async () => {
    const insert = vi.fn();
    canvasStore.setState({ selectedEdge: null, insertOperator: insert });
    await paletteAdd({ key: "operator:map", label: "map" }, { x: 1, y: 2 });
    expect(shown()).toEqual([
      "Select an edge on the canvas, then press Enter to insert map.",
    ]);
    expect(insert).not.toHaveBeenCalled();
  });

  it("F-308 UX-15 QA-11: Enter on an operator inserts it into the selected edge and says what it did", async () => {
    const insert = vi.fn().mockResolvedValue({
      ok: true,
      name: "map",
      path: null,
      node: null,
      summary: "Inserted map into the edge to B.",
      open: null,
    });
    canvasStore.setState({
      activeTab: "main.nf#",
      selectedEdge: "e1",
      insertOperator: insert,
    });
    await paletteAdd({ key: "operator:map", label: "map" }, { x: 1, y: 2 });
    expect(insert).toHaveBeenCalledWith({
      item: "operator:map",
      label: "map",
      tab: "main.nf#",
      edge: "e1",
      at: null,
    });
    expect(shown().at(-1)?.trim()).toBe("Inserted map into the edge to B.");
  });

  it("F-308 UX-15: an operator dropped on empty canvas says to drop it on an edge; on an edge it inserts there at the drop point", async () => {
    const insert = vi.fn().mockResolvedValue({
      ok: false,
      message: "Couldn't add map: No. Nothing was changed.",
    });
    canvasStore.setState({ activeTab: "main.nf#", insertOperator: insert });
    await paletteDropOperator({ key: "operator:map" }, null, { x: 1, y: 2 });
    expect(shown().at(-1)?.trim()).toBe(
      "Drop an operator on an edge to insert it.",
    );
    expect(insert).not.toHaveBeenCalled();
    await paletteDropOperator({ key: "operator:map" }, "e2", { x: 1, y: 2 });
    expect(insert).toHaveBeenCalledWith({
      item: "operator:map",
      label: "operator:map",
      tab: "main.nf#",
      edge: "e2",
      at: { x: 1, y: 2 },
    });
    expect(shown().at(-1)?.trim()).toBe(
      "Couldn't add map: No. Nothing was changed.",
    );
  });
});

describe("F-504 registry keys", () => {
  it("F-504: registry: keys route to insertFromRegistry; the toast names the include and says when the folder was reused", async () => {
    const insert = vi.fn().mockResolvedValue({
      ok: true,
      name: "FASTQC_2",
      path: "modules/nf-core/fastqc/main.nf",
      node: null,
      summary:
        "Inserted nf-core/fastqc as FASTQC as FASTQC_2 in the entry workflow. The folder modules/nf-core/fastqc was already in the project, so it was reused.",
      open: null,
    });
    canvasStore.setState({ activeTab: "main.nf#", insertFromRegistry: insert });
    await paletteAdd({ key: "registry:nf-core/fastqc" }, { x: 1, y: 2 });
    expect(insert).toHaveBeenCalledWith({
      module: "nf-core/fastqc",
      tab: "main.nf#",
      at: { x: 1, y: 2 },
    });
    expect(shown().at(-1)).toContain(
      "was already in the project, so it was reused",
    );
    insert.mockResolvedValue({
      ok: false,
      message: "Couldn't insert nf-core/fastqc: no. Nothing was changed.",
    });
    await paletteAdd({ key: "registry:nf-core/fastqc" }, null);
    expect(shown().at(-1)?.trim()).toBe(
      "Couldn't insert nf-core/fastqc: no. Nothing was changed.",
    );
  });
});
