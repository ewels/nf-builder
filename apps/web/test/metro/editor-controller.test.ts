// F-727: the messages between the Metro map page and nf-metro's editor, and what keeps file and frame in step.
import { describe, expect, it, vi } from "vitest";
import {
  createEditorController,
  type Drawing,
  type HostMessage,
} from "../../src/metro/editor-controller";

const ORIGIN = "https://app.test";

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

function setup(text: string | null = "one") {
  const frame = {};
  const state = {
    file: text,
    readOnly: false,
    theme: "dark" as "light" | "dark",
    refusal: null as string | null,
  };
  const posted: HostMessage[] = [];
  const written: string[] = [];
  const saved: [string, string][] = [];
  const drawings: Drawing[] = [];
  const history: string[] = [];
  const order: string[] = [];
  const failed: string[] = [];
  const refused: string[] = [];
  /** Writes wait for `release`, when held. */
  let hold: (() => void)[] | null = null;
  const controller = createEditorController({
    frame: () => frame,
    origin: ORIGIN,
    post: (m) => posted.push(m),
    read: async () => state.file,
    write: async (source) => {
      if (hold) await new Promise<void>((r) => hold?.push(r));
      if (state.refusal !== null) return state.refusal;
      state.file = source;
      written.push(source);
      order.push(`write ${source}`);
      // the engine announces the change while the write is still pending
      void controller.sync();
      return null;
    },
    save: async (mmd, svg) => {
      saved.push([mmd, svg]);
    },
    ready: () => {},
    drawn: (d) => drawings.push(d),
    // as the canvas store does: the registered flushes are awaited first
    history: async (a) => {
      history.push(a);
      order.push(a);
      await controller.flush();
    },
    failed: (e) => failed.push(e),
    refused: (m) => refused.push(m),
    readOnly: () => state.readOnly,
    theme: () => state.theme,
  });
  const say = (data: unknown, source: unknown = frame, origin = ORIGIN) =>
    controller.receive({ data, source, origin });
  const loads = () =>
    posted.flatMap((m) => (m.type === "load" ? [m.source] : []));
  return {
    controller,
    state,
    posted,
    written,
    saved,
    drawings,
    history,
    order,
    failed,
    refused,
    say,
    loads,
    holdWrites: () => {
      hold = [];
    },
    releaseWrites: async () => {
      while (hold && hold.length > 0) {
        hold.shift()?.();
        await settle();
      }
    },
  };
}

async function opened(text = "one") {
  const s = setup(text);
  s.say({ type: "ready" });
  await settle();
  s.posted.length = 0;
  return s;
}

const drawing = (source: string, over: Partial<Drawing> = {}) => ({
  type: "drawing",
  source,
  svg: `<svg>${source}</svg>`,
  error: null,
  missingLogos: [],
  ...over,
});

describe("F-727 metro editor controller", () => {
  it("F-727: ready sends the theme and then the file, and opening a map writes nothing", async () => {
    const s = setup();
    s.say({ type: "ready" });
    await settle();
    expect(s.posted).toEqual([
      { type: "theme", theme: "dark" },
      { type: "load", source: "one", readOnly: false },
    ]);
    await s.controller.sync();
    expect(s.loads()).toEqual(["one"]);
    expect(s.written).toEqual([]);
    expect(s.saved).toEqual([]);
  });

  it("F-727: messages from another window or origin are ignored", async () => {
    const s = await opened();
    s.say({ type: "change", source: "evil" }, {});
    s.say({ type: "change", source: "evil" }, null);
    const frame = {};
    s.say({ type: "change", source: "evil" }, frame, "https://other.test");
    s.say({ type: "change", source: 3 });
    s.say(null);
    await settle();
    expect(s.written).toEqual([]);
  });

  it("F-727: a change is written, and its echo doesn't load the frame again", async () => {
    const s = await opened();
    s.say({ type: "change", source: "two" });
    await settle();
    expect(s.written).toEqual(["two"]);
    await s.controller.sync();
    expect(s.loads()).toEqual([]);
  });

  it("F-727: two quick changes are written in order and never bring back the first", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "change", source: "two" });
    s.say({ type: "change", source: "three" });
    await s.controller.sync();
    await settle();
    await s.releaseWrites();
    await s.controller.flush();
    expect(s.written).toEqual(["two", "three"]);
    expect(s.loads()).toEqual([]);
  });

  it("F-727: a file changed elsewhere (undo, Code, Build from workflow) is loaded", async () => {
    const s = await opened();
    s.state.file = "built";
    await s.controller.sync();
    expect(s.loads()).toEqual(["built"]);
    await s.controller.sync();
    expect(s.loads()).toEqual(["built"]);
    s.state.file = null;
    await s.controller.sync();
    expect(s.loads()).toEqual(["built"]);
  });

  it("F-727: a change elsewhere while a write is pending is compared once it is written", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "change", source: "two" });
    await settle();
    await s.controller.sync();
    expect(s.loads()).toEqual([]);
    await s.releaseWrites();
    expect(s.loads()).toEqual([]);
  });

  it("F-727: a refused write says so and loads the file back", async () => {
    const s = await opened();
    s.state.refusal = "No room.";
    s.say({ type: "change", source: "two" });
    await settle();
    expect(s.refused).toEqual(["No room."]);
    expect(s.loads()).toEqual(["one"]);
  });

  it("F-727: a pending change is still written after the editor closes, and nothing is posted then", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "change", source: "two" });
    s.controller.dispose();
    s.say({ type: "change", source: "three" });
    await settle();
    await s.releaseWrites();
    expect(s.written).toEqual(["two"]);
    expect(s.posted).toEqual([]);
  });

  it("F-727: a drawing is saved after its change is written, and only for the file's text, with no error or missing logo", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "change", source: "two" });
    s.say(drawing("two"));
    await settle();
    expect(s.saved).toEqual([]);
    await s.releaseWrites();
    expect(s.saved).toEqual([["two", "<svg>two</svg>"]]);
    s.say(drawing("stale"));
    s.say(drawing("two", { svg: null }));
    s.say(drawing("two", { error: "no metro line" }));
    s.say(drawing("two", { missingLogos: ["logo.png"] }));
    await settle();
    expect(s.saved).toHaveLength(1);
    // all are kept for the page
    expect(s.drawings).toHaveLength(5);
  });

  it("F-727: a read-only project is loaded read-only and nothing is written", async () => {
    const s = await opened();
    s.state.readOnly = true;
    s.controller.reload();
    await settle();
    expect(s.posted).toEqual([{ type: "load", source: "one", readOnly: true }]);
    s.say({ type: "change", source: "two" });
    s.say(drawing("one"));
    s.say({ type: "undo" });
    s.controller.edit([{ op: "ignore", pattern: "x" }]);
    await settle();
    expect(s.written).toEqual([]);
    expect(s.saved).toEqual([]);
    expect(s.history).toEqual([]);
    expect(s.posted.filter((m) => m.type === "edit")).toEqual([]);
  });

  it("F-727: undo, redo, theme, edits and selection pass through", async () => {
    const s = await opened();
    s.say({ type: "undo" });
    s.say({ type: "redo" });
    await settle();
    expect(s.history).toEqual(["undo", "redo"]);
    s.state.theme = "light";
    s.controller.retheme();
    s.controller.edit([{ op: "delete-station", station: "a" }]);
    s.controller.select("a");
    expect(s.posted).toEqual([
      { type: "theme", theme: "light" },
      { type: "edit", edits: [{ op: "delete-station", station: "a" }] },
      { type: "select", station: "a" },
    ]);
  });

  it("F-727 UX-70: an undo that follows a change acts once that change is written, and one before the next change", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "change", source: "two" });
    s.say({ type: "undo" });
    s.say({ type: "change", source: "three" });
    await settle();
    expect(s.order).toEqual([]);
    await s.releaseWrites();
    expect(s.order).toEqual(["write two", "undo", "write three"]);
    await s.controller.flush();
  });

  it("F-727 FI-55: a renderer that can't start is reported to the page", async () => {
    const s = setup();
    s.say({ type: "failed", error: "Renderer failed to start: no wasm" });
    expect(s.failed).toEqual(["Renderer failed to start: no wasm"]);
  });

  it("F-727: flush waits while the frame is busy, then for the write of what it was busy with", async () => {
    const s = await opened();
    s.holdWrites();
    s.say({ type: "busy", busy: true });
    expect(s.controller.busy()).toBe(true);
    let flushed = false;
    void s.controller.flush().then(() => {
      flushed = true;
    });
    await settle();
    expect(flushed).toBe(false);
    s.say({ type: "change", source: "two" });
    s.say({ type: "busy", busy: false });
    await settle();
    expect(s.controller.busy()).toBe(false);
    expect(flushed).toBe(false);
    await s.releaseWrites();
    expect(flushed).toBe(true);
    expect(s.written).toEqual(["two"]);
  });

  it("F-727: a frame that stays busy holds flush for 5 s at most", async () => {
    const s = await opened();
    vi.useFakeTimers();
    s.say({ type: "busy", busy: true });
    let flushed = false;
    void s.controller.flush().then(() => {
      flushed = true;
    });
    await vi.advanceTimersByTimeAsync(4900);
    expect(flushed).toBe(false);
    expect(s.refused).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(flushed).toBe(true);
    expect(s.refused).toEqual([
      "The last change to the map wasn't saved: the editor took too long to draw it.",
    ]);
    vi.useRealTimers();
  });

  it.each(["load", "dispose"])(
    "F-727: %s leaves no flush waiting on a busy frame",
    async (how) => {
      const s = await opened();
      s.say({ type: "busy", busy: true });
      let flushed = false;
      void s.controller.flush().then(() => {
        flushed = true;
      });
      if (how === "load") s.controller.reload();
      else s.controller.dispose();
      await settle();
      expect(flushed).toBe(true);
      expect(s.controller.busy()).toBe(false);
      expect(s.refused).toEqual([]);
    },
  );
});
