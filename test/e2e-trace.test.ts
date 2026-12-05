import { describe, expect, it } from "vitest";
import { framesOver, scriptActivity } from "../e2e/trace.ts";

const url = "http://localhost:4173/assets/source-abc.js";
const thread = (pid: number, tid: number, name: string) => ({
  ph: "M",
  name: "thread_name",
  pid,
  tid,
  args: { name },
});
const profile = (pid: number, tid: number, id: string) => ({
  ph: "P",
  name: "Profile",
  pid,
  tid,
  id,
  args: { data: { startTime: 0 } },
});
const chunk = (
  pid: number,
  tid: number,
  id: string,
  nodes: { id: number; url: string }[],
  samples: number[],
) => ({
  ph: "P",
  name: "ProfileChunk",
  pid,
  tid,
  id,
  args: {
    data: {
      cpuProfile: {
        nodes: nodes.map((n) => ({ id: n.id, callFrame: { url: n.url } })),
        samples,
      },
    },
  },
});

describe("trace analysis", () => {
  it("F-113 step 2: scriptActivity attributes CPU samples and module compiles to threads by URL", () => {
    const trace = {
      traceEvents: [
        thread(1, 10, "CrRendererMain"),
        thread(1, 20, "DedicatedWorker thread"),
        thread(1, 30, "v8:ProfEvntProc"),
        profile(1, 10, "0x1"),
        profile(1, 20, "0x2"),
        chunk(
          1,
          10,
          "0x1",
          [
            { id: 1, url: "" },
            { id: 2, url: "http://localhost:4173/assets/index.js" },
          ],
          [1, 2, 2],
        ),
        // the nodes arrive in one chunk and samples in the next
        chunk(1, 30, "0x2", [{ id: 1, url }], [1, 1]),
        chunk(1, 30, "0x2", [], [1]),
        {
          ph: "X",
          name: "v8.compileModule",
          pid: 1,
          tid: 20,
          args: { fileName: url },
        },
        {
          ph: "X",
          name: "v8.compileModule",
          pid: 1,
          tid: 10,
          args: { fileName: "http://localhost:4173/assets/index.js" },
        },
        {
          ph: "X",
          name: "v8.evaluateModule",
          pid: 1,
          tid: 20,
          args: { fileName: url },
        },
      ],
    };
    const activity = scriptActivity(trace, (u) => u.includes("source-"));
    expect(activity.get("CrRendererMain")).toEqual({
      samples: 0,
      total: 3,
      compiles: 0,
    });
    expect(activity.get("DedicatedWorker thread")).toEqual({
      samples: 3,
      total: 3,
      compiles: 1,
    });
  });

  it("F-113 step 2: a trace without thread names or profiles is rejected", () => {
    expect(() => scriptActivity({ traceEvents: [] }, () => true)).toThrow(
      /thread/i,
    );
    expect(() =>
      scriptActivity(
        { traceEvents: [thread(1, 10, "CrRendererMain")] },
        () => true,
      ),
    ).toThrow(/profile/i);
  });

  it("F-113 step 2: a thread whose profile has no samples reports a zero total (main thread not profiled)", () => {
    const trace = {
      traceEvents: [
        thread(1, 10, "CrRendererMain"),
        thread(1, 20, "DedicatedWorker thread"),
        thread(1, 30, "v8:ProfEvntProc"),
        profile(1, 10, "0x1"),
        profile(1, 20, "0x2"),
        chunk(1, 30, "0x2", [{ id: 1, url }], [1]),
      ],
    };
    const activity = scriptActivity(trace, (u) => u.includes("source-"));
    expect(activity.get("CrRendererMain")).toEqual({
      samples: 0,
      total: 0,
      compiles: 0,
    });
    expect(activity.get("DedicatedWorker thread")?.total).toBe(1);
  });

  it("F-702 QA-05: framesOver counts DrawFrame intervals over 32 ms", () => {
    const draw = (ts: number, pid = 1) => ({
      ph: "I",
      name: "DrawFrame",
      pid,
      tid: 5,
      ts,
    });
    const trace = {
      traceEvents: [
        // 16 ms, 16 ms, 40 ms, 33 ms, 32 ms (not over)
        draw(1_000_000),
        draw(1_016_000),
        draw(1_032_000),
        draw(1_072_000),
        draw(1_105_000),
        draw(1_137_000),
        // another process's frames don't join the first's intervals
        draw(9_000_000, 2),
        { ph: "I", name: "BeginFrame", pid: 1, tid: 5, ts: 5_000_000 },
      ],
    };
    expect(framesOver(trace, 32)).toEqual({
      frames: 7,
      over: 2,
      max: 40,
      fallback: false,
    });
    expect(framesOver({ traceEvents: [draw(1)] }, 32)).toEqual({
      frames: 1,
      over: 0,
      max: 0,
      fallback: false,
    });
    // no DrawFrame (the headless shell): compositor commits are the frames
    const commit = (ts: number) => ({
      ph: "I",
      name: "BeginCommitCompositorFrame",
      pid: 1,
      tid: 5,
      ts,
    });
    expect(
      framesOver(
        { traceEvents: [commit(0), commit(16000), commit(60000)] },
        32,
      ),
    ).toEqual({ frames: 3, over: 1, max: 44, fallback: true });
    expect(() => framesOver({ traceEvents: [] }, 32)).toThrow(/DrawFrame/);
  });
});
