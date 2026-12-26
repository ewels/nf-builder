import {
  CANVAS_METRICS,
  type CanvasNodeView,
  type CanvasView,
  canvasView,
  type ElkGraphIn,
  type ElkGraphOut,
  elkGraph,
  elkPositions,
} from "@nf-builder/engine";
import ELK from "elkjs/lib/elk.bundled.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { disposeElk, runElk } from "../src/layout/elk-client";
import { entryProjection } from "./f111-fixture";

/** A Worker that answers ELK's protocol with the bundled (in-thread) ELK. */
class FakeElkWorker {
  static made: FakeElkWorker[] = [];
  static failWith: string | null = null;
  /** Layout calls are never answered (the register call still is). */
  static silent = false;
  onmessage: ((answer: { data: unknown }) => void) | null = null;
  readonly #listeners = new Map<string, ((event: unknown) => void)[]>();
  terminated = false;
  readonly #inner = new ELK();

  constructor(readonly url: string) {
    FakeElkWorker.made.push(this);
  }

  addEventListener(type: string, fn: (event: unknown) => void) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), fn]);
  }

  fire(type: string, event: unknown) {
    for (const fn of this.#listeners.get(type) ?? []) fn(event);
  }

  postMessage(msg: {
    id: number;
    cmd: string;
    graph?: ElkGraphIn;
    layoutOptions?: Record<string, string>;
  }) {
    if (FakeElkWorker.failWith !== null) {
      queueMicrotask(() =>
        this.fire("error", { message: FakeElkWorker.failWith }),
      );
      return;
    }
    if (msg.cmd === "register") {
      this.onmessage?.({ data: { id: msg.id, data: [] } });
      return;
    }
    if (FakeElkWorker.silent) return;
    // biome-ignore lint/suspicious/noExplicitAny: the bundled ELK's types want its own node type
    void this.#inner.layout(msg.graph as any).then((data) => {
      this.onmessage?.({ data: { id: msg.id, data } });
    });
  }

  terminate() {
    this.terminated = true;
  }
}

const INPUTS = ["a", "b", "c", "d", "e", "f"];

/** One take pill per name in `takes`, each feeding the input of the same name on a code card. */
function takesIntoCard(takes: readonly string[]): CanvasView {
  const port = (id: string) => ({
    id,
    label: id,
    type: null,
    dataflow: "unknown" as const,
  });
  const base = {
    subtitle: null,
    note: null,
    badge: null,
    opens: false,
    x: 0,
    y: 0,
    width: 208,
    rowHeight: 20,
  };
  const pills = takes.map(
    (name): CanvasNodeView => ({
      ...base,
      id: `take-${name}`,
      kind: "take",
      appearance: "take",
      shape: "pill",
      title: name,
      kindWord: "take",
      inputs: [],
      outputs: [port("out")],
      ariaLabel: name,
      height: 40,
    }),
  );
  const card: CanvasNodeView = {
    ...base,
    id: "code",
    kind: "code",
    appearance: "code",
    shape: "card",
    title: "code",
    kindWord: "code",
    inputs: INPUTS.map(port),
    outputs: [],
    ariaLabel: "code",
    height: CANVAS_METRICS.headerHeight + INPUTS.length * 20,
  };
  return {
    nodes: [...pills, card],
    edges: takes.map((name) => ({
      id: `edge-${name}`,
      source: `take-${name}`,
      sourcePort: "out",
      target: "code",
      targetPort: name,
      dataflow: "channel" as const,
      tooltip: "",
    })),
  };
}

/** The names of the takes, top to bottom, as ELK places them. */
async function takeOrder(view: CanvasView): Promise<string[]> {
  const out = (await new ELK().layout(
    // biome-ignore lint/suspicious/noExplicitAny: the bundled ELK's types want its own node type
    elkGraph(view) as any,
  )) as ElkGraphOut;
  const at = elkPositions(out);
  return view.nodes
    .filter((n) => n.kind === "take")
    .sort((a, b) => (at[a.id]?.y ?? 0) - (at[b.id]?.y ?? 0))
    .map((n) => n.title);
}

afterEach(() => {
  disposeElk();
  FakeElkWorker.made = [];
  FakeElkWorker.failWith = null;
  FakeElkWorker.silent = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("F-207 ELK client", () => {
  it("F-207 ADR-0008: a layout ELK doesn't answer within 30 s rejects, the stuck worker is terminated, and the next call starts a fresh one", async () => {
    vi.stubGlobal("Worker", FakeElkWorker);
    const graph = elkGraph(
      canvasView(await entryProjection(), { portLabels: true }),
    );
    await runElk(graph); // starts the worker and loads elk-api
    vi.useFakeTimers();
    FakeElkWorker.silent = true;
    const stuck = runElk(graph);
    const outcome = expect(stuck).rejects.toThrow(/30 seconds/);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(FakeElkWorker.made[0]?.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    expect(FakeElkWorker.made[0]?.terminated).toBe(true);
    FakeElkWorker.silent = false;
    vi.useRealTimers();
    const out = await runElk(graph);
    expect(Object.keys(elkPositions(out)).length).toBe(graph.children.length);
    expect(FakeElkWorker.made).toHaveLength(2);
  });

  it("F-207 ADR-0008: when a stuck worker is stopped, every call still waiting on it rejects at once", async () => {
    vi.stubGlobal("Worker", FakeElkWorker);
    const graph = elkGraph(
      canvasView(await entryProjection(), { portLabels: true }),
    );
    await runElk(graph);
    vi.useFakeTimers();
    FakeElkWorker.silent = true;
    const first = runElk(graph);
    const firstOutcome = expect(first).rejects.toThrow(/30 seconds/);
    await vi.advanceTimersByTimeAsync(10_000);
    const second = runElk(graph);
    const secondOutcome = expect(second).rejects.toThrow(/ELK worker/);
    // the first call's timer stops the worker at 30 s; the second would otherwise wait until 40 s
    await vi.advanceTimersByTimeAsync(20_000);
    await firstOutcome;
    await secondOutcome;
    expect(FakeElkWorker.made[0]?.terminated).toBe(true);
  });

  it("F-207 ADR-0008: ELK lays out the f111-start-typed entry workflow deterministically, with no overlaps and every edge left to right", async () => {
    const view = canvasView(await entryProjection(), { portLabels: true });
    expect(view.nodes.length).toBeGreaterThan(3);
    const graph = elkGraph(view);
    const layout = async () =>
      elkPositions(
        (await new ELK().layout(
          // biome-ignore lint/suspicious/noExplicitAny: the bundled ELK's types want its own node type
          structuredClone(graph) as any,
        )) as ElkGraphOut,
      );
    const first = await layout();
    expect(await layout()).toEqual(first);
    expect(Object.keys(first).sort()).toEqual(
      view.nodes.map((n) => n.id).sort(),
    );
    const boxes = view.nodes.map((n) => ({ n, p: first[n.id] }));
    for (const a of boxes)
      for (const b of boxes) {
        if (a.n.id >= b.n.id || !a.p || !b.p) continue;
        const apart =
          a.p.x + a.n.width <= b.p.x ||
          b.p.x + b.n.width <= a.p.x ||
          a.p.y + a.n.height <= b.p.y ||
          b.p.y + b.n.height <= a.p.y;
        expect(apart, `${a.n.id} and ${b.n.id} overlap`).toBe(true);
      }
    expect(view.edges.length).toBeGreaterThan(0);
    for (const e of view.edges) {
      const s = view.nodes.find((n) => n.id === e.source);
      const t = view.nodes.find((n) => n.id === e.target);
      const sp = first[e.source];
      const tp = first[e.target];
      if (!s || !t || !sp || !tp) throw new Error("edge end missing");
      expect(sp.x + s.width, `${e.source} to ${e.target}`).toBeLessThanOrEqual(
        tp.x,
      );
    }
  });

  it("F-207 UX-26 ADR-0141: takes feeding a card's inputs are stacked in input order, so no edges cross", async () => {
    expect(await takeOrder(takesIntoCard(INPUTS))).toEqual(INPUTS);
  });

  it("F-207 UX-26 ADR-0141: takes listed in another order than the inputs they feed are still stacked in input order", async () => {
    const shuffled = ["d", "a", "f", "c", "b", "e"];
    expect(await takeOrder(takesIntoCard(shuffled))).toEqual(INPUTS);
  });

  it("F-207 QA-01 ADR-0003: no worker starts until ELK is first asked for, and one worker serves every later call", async () => {
    vi.stubGlobal("Worker", FakeElkWorker);
    expect(FakeElkWorker.made).toHaveLength(0);
    const graph = elkGraph(
      canvasView(await entryProjection(), { portLabels: true }),
    );
    expect(FakeElkWorker.made).toHaveLength(0);
    const out = await runElk(graph);
    expect(Object.keys(elkPositions(out)).length).toBe(graph.children.length);
    await runElk(graph);
    expect(FakeElkWorker.made).toHaveLength(1);
    expect(FakeElkWorker.made[0]?.url).toMatch(/elk-worker/);
  });

  it("F-207 ADR-0008: a worker error rejects the call, and the next call starts a new worker; disposeElk terminates the worker", async () => {
    vi.stubGlobal("Worker", FakeElkWorker);
    const graph = elkGraph(
      canvasView(await entryProjection(), { portLabels: true }),
    );
    FakeElkWorker.failWith = "could not load";
    await expect(runElk(graph)).rejects.toThrow(/could not load/);
    expect(FakeElkWorker.made[0]?.terminated).toBe(true);
    FakeElkWorker.failWith = null;
    await runElk(graph);
    expect(FakeElkWorker.made).toHaveLength(2);
    disposeElk();
    expect(FakeElkWorker.made[1]?.terminated).toBe(true);
    disposeElk(); // harmless twice
  });

  it("F-207: a Worker constructor that throws rejects the call instead of throwing", async () => {
    vi.stubGlobal(
      "Worker",
      class {
        constructor() {
          throw new Error("blocked by policy");
        }
      },
    );
    await expect(
      runElk({ id: "root", layoutOptions: {}, children: [], edges: [] }),
    ).rejects.toThrow(/blocked by policy/);
  });
});
