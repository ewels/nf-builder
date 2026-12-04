import { metroHash } from "@nf-builder/engine";
import { describe, expect, it, vi } from "vitest";
import { createMetroStore, hasStations } from "../../src/metro/metro-store";

const MMD = "assets/metro_map.mmd";
const SVG = "docs/images/metro_map.svg";
const MAP = "graph LR\n    a[A]\n    b[B]\n    a -->|main| b\n";
const marked = (mmd: string) =>
  `<?xml version="1.0"?>\n<!-- nf-builder: rendered from ${MMD} sha256:${metroHash(mmd)} -->\n<svg/>`;

function setup(
  files: Record<string, string | null>,
  over: { readOnly?: boolean; hidden?: boolean } = {},
) {
  const timers: (() => void)[] = [];
  const written: { mmd: string; svg: string }[] = [];
  const render = vi.fn(async (source: string) => `<svg>${source.length}</svg>`);
  const store = createMetroStore({
    read: async (path) => files[path] ?? null,
    write: async (w) => {
      written.push(w);
      files[SVG] = marked(w.mmd);
      return null;
    },
    renderer: async () => ({ render, dispose: () => undefined }),
    readOnly: () => over.readOnly === true,
    hidden: () => over.hidden === true,
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => undefined,
  });
  const fire = async () => {
    for (const t of timers.splice(0)) t();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { store, files, render, written, timers, fire };
}

describe("F-607 metro store", () => {
  it("F-607 FI-54: a stale SVG (marker hash ≠ .mmd hash) is rendered after the debounce and written with setMetroSvg", async () => {
    const s = setup({ [MMD]: MAP, [SVG]: marked("old\n") });
    await s.store.getState().check(1);
    expect(s.render).not.toHaveBeenCalled();
    expect(s.timers).toHaveLength(1);
    await s.fire();
    expect(s.render).toHaveBeenCalledWith(MAP);
    expect(s.written).toEqual([
      { mmd: MAP, svg: "<svg>" + MAP.length + "</svg>" },
    ]);
    expect(s.store.getState().status).toBe("idle");
    // a missing SVG is stale too
    const none = setup({ [MMD]: MAP });
    await none.store.getState().check(1);
    await none.fire();
    expect(none.written).toHaveLength(1);
  });

  it("F-607 FI-54: a current SVG, a map with no stations, read-only and a hidden page render nothing", async () => {
    for (const s of [
      setup({ [MMD]: MAP, [SVG]: marked(MAP) }),
      setup({ [MMD]: "graph LR\n" }),
      setup({ [MMD]: MAP }, { readOnly: true }),
      setup({ [MMD]: MAP }, { hidden: true }),
      setup({}),
    ]) {
      await s.store.getState().check(1);
      await s.fire();
      expect(s.render).not.toHaveBeenCalled();
      expect(s.timers).toEqual([]);
      expect(s.store.getState().status).toBe("idle");
    }
    expect(hasStations("graph LR\n")).toBe(false);
    expect(hasStations(MAP)).toBe(true);
  });

  it("F-607 FI-54: after undo the SVG is rendered again, and a render error is shown", async () => {
    const s = setup({ [MMD]: MAP, [SVG]: marked(MAP) });
    await s.store.getState().check(1);
    expect(s.render).not.toHaveBeenCalled();
    // undo gives the .mmd another text, so the marker no longer matches
    s.files[MMD] = `${MAP}    c[C]\n`;
    await s.store.getState().check(2);
    await s.fire();
    expect(s.render).toHaveBeenCalledWith(`${MAP}    c[C]\n`);
    s.files[MMD] = `${MAP}    d[D]\n`;
    s.render.mockRejectedValueOnce(new Error("boom"));
    await s.store.getState().check(3);
    await s.fire();
    expect(s.store.getState()).toMatchObject({
      status: "error",
      message: "boom",
    });
  });
});
