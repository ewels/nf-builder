// @vitest-environment jsdom
// F-727: the editor's frame on the Metro map page: what it says when it can't start or draw, and what it saves.
import { metroHash } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import MetroEditor from "../src/metro/metro-editor";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "assets/metro_map.mmd";
const MAP = "%% Built by nf-builder from the entry workflow.\ngraph LR\n";

const engine = vi.hoisted(() => ({
  files: {} as Record<string, string>,
  saved: [] as { mmd: string; svg: string }[],
  differences: null as unknown,
  listeners: new Set<
    (change: { files: { path: string; text: string | null }[] }) => void
  >(),
}));
vi.mock("../src/engine/engine-client", () => ({
  getEngine: () => ({
    readFile: async (path: string) => engine.files[path] ?? null,
    setMetroSvg: async (write: { mmd: string; svg: string }) => {
      engine.saved.push(write);
      return { files: [] };
    },
    metroDifferences: async () => engine.differences,
  }),
  onEngineChange: (
    listener: Parameters<(typeof engine.listeners)["add"]>[0],
  ) => {
    engine.listeners.add(listener);
    return () => engine.listeners.delete(listener);
  },
}));
const store = vi.hoisted(() => ({
  released: 0,
  drawing: null as null | Record<string, unknown>,
  listeners: new Set<() => void>(),
}));
vi.mock("../src/metro/metro-store", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    editMetro: () => () => {
      store.released++;
    },
    setMetroDrawing: (path: string, drawing: object) => {
      store.drawing = { ...drawing, path };
      for (const listener of store.listeners) listener();
    },
    useMetro: <T,>(selector: (s: { drawing: unknown }) => T): T =>
      useSyncExternalStore(
        (listener) => {
          store.listeners.add(listener);
          return () => store.listeners.delete(listener);
        },
        () => selector(store),
      ),
  };
});

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
beforeEach(() => {
  vi.useFakeTimers();
  engine.files = { [PATH]: MAP };
  engine.saved = [];
  engine.differences = null;
  store.released = 0;
  store.drawing = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  pageStore.getState().reset();
  vi.useRealTimers();
});

const show = async (imported = false, foreign = false) => {
  await act(async () =>
    root.render(
      <MetroEditor path={PATH} imported={imported} foreign={foreign} />,
    ),
  );
  return host.querySelector("iframe") as HTMLIFrameElement;
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const say = (frame: HTMLIFrameElement, data: unknown) =>
  act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data,
        origin: location.origin,
        source: frame.contentWindow,
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
  });
const drawing = (over: object = {}) => ({
  type: "drawing",
  source: MAP,
  svg: "<svg/>",
  error: null,
  missingLogos: [],
  ...over,
});
const alert = () => host.querySelector('[role="alert"]')?.textContent;

describe("F-727 metro editor", () => {
  it("F-727: the frame is nf-builder's own editor page, named", async () => {
    const frame = await show();
    expect(frame.title).toBe("Metro map editor");
    expect(frame.getAttribute("src")).toBe("/metro/playground/index.html");
  });

  it("F-727: a page that doesn't load says so, offers Code, and the map is drawn without it", async () => {
    await show();
    await wait(29_000);
    expect(alert()).toBeUndefined();
    await wait(2000);
    expect(alert()).toContain("The map editor couldn't start.");
    expect(alert()).toContain("Its page didn't load.");
    expect(store.released).toBeGreaterThan(0);
    const code = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Open Code",
    );
    act(() => code?.click());
    expect(pageStore.getState().modes[PATH]).toBe("code");
  });

  it("F-727: the editor's own reason for a renderer that didn't start is shown", async () => {
    const frame = await show();
    await say(frame, {
      type: "failed",
      error: "Renderer failed to start: no wasm",
    });
    expect(alert()).toContain("Renderer failed to start: no wasm");
    expect(store.released).toBeGreaterThan(0);
    await wait(200_000);
    expect(alert()).toContain("no wasm");
  });

  it("F-727: a map that can't be drawn shows nf-metro's reason and Open Code, and nothing is saved", async () => {
    const frame = await show();
    await say(frame, { type: "ready" });
    await say(
      frame,
      drawing({ svg: null, error: "ValueError: no metro line" }),
    );
    expect(alert()).toContain("The metro map couldn't be drawn.");
    expect(alert()).toContain("no metro line");
    expect(alert()).not.toContain("ValueError");
    expect(engine.saved).toEqual([]);
    await wait(200_000);
    expect(alert()).not.toContain("couldn't start");
  });

  it("F-727: the drawing is saved unless the project's SVG is already that of this text", async () => {
    const frame = await show();
    await say(frame, { type: "ready" });
    await say(frame, drawing());
    expect(engine.saved).toEqual([{ mmd: MAP, svg: "<svg/>" }]);
    engine.files["docs/images/metro_map.svg"] =
      `<!-- nf-builder: rendered from ${PATH} sha256:${metroHash(MAP)} -->`;
    await say(frame, drawing());
    expect(engine.saved).toHaveLength(1);
  });

  it("F-727: missing logos, a foreign SVG and an imported map are said", async () => {
    const frame = await show(false, true);
    await say(frame, { type: "ready" });
    await say(frame, drawing({ missingLogos: ["logo.png"] }));
    expect(host.textContent).toContain("logo.png");
    expect(host.textContent).toContain("so it isn't replaced");
    await show(true);
    expect(host.querySelector('[role="note"]')?.textContent).toBe(
      "nf-builder doesn't save a picture of this map. Use Download SVG to keep one.",
    );
  });

  it("F-727 FI-54: the map is loaded again when the project's SVG goes, so its drawing is saved", async () => {
    const frame = await show(false, true);
    await say(frame, { type: "ready" });
    const post = vi.spyOn(frame.contentWindow as Window, "postMessage");
    await act(async () => {
      for (const listener of engine.listeners)
        listener({
          files: [{ path: "docs/images/metro_map.svg", text: null }],
        });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: "load", source: MAP }),
      location.origin,
    );
  });

  it("F-727: while the editor is busy, leaving the page waits for it", async () => {
    const frame = await show();
    pageStore.getState().open("metro");
    await say(frame, { type: "ready" });
    await say(frame, { type: "busy", busy: true });
    pageStore.getState().open("config");
    expect(pageStore.getState().page).toBe("metro");
    await say(frame, { type: "busy", busy: false });
    await wait(0);
    expect(pageStore.getState().page).toBe("config");
    // once it is gone it holds nothing
    await say(frame, { type: "busy", busy: true });
    act(() => root.render(null));
    pageStore.getState().open("settings");
    expect(pageStore.getState().page).toBe("settings");
  });

  it("F-727: a refused write leaves the differences' actions usable", async () => {
    engine.differences = {
      revision: 1,
      added: [],
      removed: [],
      byName: [{ station: "a", pattern: "^A$" }],
      processes: ["A"],
      stations: [],
      scope: null,
      ignored: 0,
    };
    canvasStore.setState({
      apply: async () => ({ ok: false, code: "stale", message: "no" }) as never,
    });
    const frame = await show();
    await say(frame, { type: "ready" });
    const link = () =>
      [...host.querySelectorAll("button")].find(
        (b) => b.textContent === "Link 1 station by name",
      ) as HTMLButtonElement;
    await act(async () => link().click());
    expect(link().disabled).toBe(true);
    await say(frame, { type: "change", source: `${MAP}%% changed\n` });
    await wait(0);
    expect(link().disabled).toBe(false);
  });
});
