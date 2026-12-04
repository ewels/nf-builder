import { describe, expect, it, vi } from "vitest";
import { createMetroRenderer } from "../../src/metro/metro-client";
import type { MetroReply, MetroRequest } from "../../src/metro/protocol";

class FakeWorker {
  sent: MetroRequest[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<MetroReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(request: MetroRequest) {
    this.sent.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  reply(reply: MetroReply) {
    this.onmessage?.({ data: reply } as MessageEvent<MetroReply>);
  }
}

const make = (over: { bootTimeoutMs?: number } = {}) => {
  const workers: FakeWorker[] = [];
  const progress: string[] = [];
  const renderer = createMetroRenderer({
    ...over,
    createWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w as unknown as Worker;
    },
    onProgress: (d) => progress.push(d),
  });
  return { renderer, workers, progress };
};

describe("F-607 metro client", () => {
  it("F-607 FI-54: render resolves the svg; progress is passed on; the worker starts on the first render only", async () => {
    const { renderer, workers, progress } = make();
    expect(workers).toHaveLength(0);
    const first = renderer.render("graph LR\n");
    workers[0]?.reply({ type: "progress", detail: "Starting Python" });
    workers[0]?.reply({ type: "svg", id: 1, svg: "<svg/>" });
    expect(await first).toBe("<svg/>");
    expect(progress).toEqual(["Starting Python"]);
    const second = renderer.render("x");
    workers[0]?.reply({ type: "svg", id: 2, svg: "<svg>2</svg>" });
    expect(await second).toBe("<svg>2</svg>");
    expect(workers).toHaveLength(1);
    expect(workers[0]?.sent.map((m) => m.source)).toEqual(["graph LR\n", "x"]);
  });

  it("F-607 FI-54: a worker error rejects", async () => {
    const { renderer, workers } = make();
    const a = renderer.render("x");
    workers[0]?.reply({ type: "error", id: 1, message: "bad map" });
    await expect(a).rejects.toThrow("bad map");
    const b = renderer.render("y");
    workers[0]?.reply({ type: "error", id: null, message: "no runtime" });
    await expect(b).rejects.toThrow("no runtime");
  });

  it("F-607 FI-54: the boot timeout rejects, stops the worker and the next render starts a new one", async () => {
    vi.useFakeTimers();
    try {
      const { renderer, workers } = make({ bootTimeoutMs: 1000 });
      const a = renderer.render("x");
      const caught = a.catch((e: Error) => e.message);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await caught).toMatch(/did not start within 1 s/);
      expect(workers[0]?.terminated).toBe(true);
      void renderer.render("y").catch(() => undefined);
      expect(workers).toHaveLength(2);
      renderer.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
