// Reads a Chromium performance trace (F-113 step 2): how many CPU profile samples and module compiles land on each
// thread for the scripts a predicate picks (the parser chunks).

interface TraceEvent {
  ph?: string;
  name?: string;
  pid?: number;
  tid?: number;
  ts?: number;
  id?: string;
  args?: {
    name?: string;
    fileName?: string;
    url?: string;
    data?: {
      cpuProfile?: {
        nodes?: { id: number; callFrame?: { url?: string } }[];
        samples?: number[];
      };
    };
  };
}

export interface ThreadActivity {
  /** CPU profile samples whose frame is in a target script. */
  samples: number;
  /** All CPU profile samples of the thread, so a thread that was never profiled can't pass for "no parsing". */
  total: number;
  compiles: number;
}

/** Per thread name; threads with no match are present with zeros. Throws on a trace with no thread names or profiles. */
export function scriptActivity(
  trace: unknown,
  isTarget: (url: string) => boolean,
): Map<string, ThreadActivity> {
  const events = (trace as { traceEvents?: TraceEvent[] }).traceEvents ?? [];
  const names = new Map<string, string>();
  const key = (e: TraceEvent) => `${e.pid}:${e.tid}`;
  for (const e of events)
    if (e.ph === "M" && e.name === "thread_name" && e.args?.name)
      names.set(key(e), e.args.name);
  if (names.size === 0) throw new Error("The trace has no thread names");
  if (!events.some((e) => e.name === "Profile"))
    throw new Error(
      "The trace has no Profile events (is the CPU profiler category on?)",
    );

  const activity = new Map<string, ThreadActivity>();
  for (const name of names.values())
    activity.set(name, { samples: 0, total: 0, compiles: 0 });
  const entry = (e: TraceEvent) => activity.get(names.get(key(e)) ?? "");

  // Chromium emits ProfileChunk events from a profiler thread; the `Profile` event with the same pid and id is on the
  // sampled thread. A profile's nodes and samples can arrive in different chunks.
  const profileKey = (e: TraceEvent) => `${e.pid}:${e.id}`;
  const sampled = new Map<string, ThreadActivity | undefined>();
  for (const e of events)
    if (e.name === "Profile") sampled.set(profileKey(e), entry(e));
  const targets = new Map<string, Set<number>>();
  for (const e of events) {
    if (e.name !== "ProfileChunk") continue;
    const set = targets.get(profileKey(e)) ?? new Set<number>();
    targets.set(profileKey(e), set);
    for (const node of e.args?.data?.cpuProfile?.nodes ?? [])
      if (isTarget(node.callFrame?.url ?? "")) set.add(node.id);
  }
  for (const e of events) {
    if (e.name === "ProfileChunk") {
      const thread = sampled.get(profileKey(e));
      const set = targets.get(profileKey(e));
      for (const id of e.args?.data?.cpuProfile?.samples ?? []) {
        if (!thread) continue;
        thread.total += 1;
        if (set?.has(id)) thread.samples += 1;
      }
    } else if (e.name === "v8.compileModule") {
      const thread = entry(e);
      if (thread && isTarget(e.args?.fileName ?? e.args?.url ?? ""))
        thread.compiles += 1;
    }
  }
  return activity;
}

interface FrameStats {
  /** Frame events counted, summed over processes. */
  frames: number;
  /** Intervals between consecutive frame events (per process) longer than the limit. */
  over: number;
  /** The longest interval in ms; 0 with fewer than two frames. */
  max: number;
  /** True when the trace had no `DrawFrame` events and the commit intervals were used (they over-state jank). */
  fallback: boolean;
}

/** Chromium's headless shell, which CI runs, draws no `DrawFrame` events; each main-thread frame still ends in this commit. The commit interval includes the input round trip, so with this fallback QA-05 over-states jank. */
const COMMIT_EVENT = "BeginCommitCompositorFrame";

/** QA-05 (F-702): the intervals between consecutive `DrawFrame` events of a process, as frame durations; those over `ms` are counted. A trace with no DrawFrame events (the headless shell) uses the compositor commit of each main-thread frame instead. Throws on a trace with neither (is the devtools.timeline category on?). */
export function framesOver(trace: unknown, ms: number): FrameStats {
  const events = (trace as { traceEvents?: TraceEvent[] }).traceEvents ?? [];
  const fallback = !events.some((e) => e.name === "DrawFrame");
  const name = fallback ? COMMIT_EVENT : "DrawFrame";
  const byProcess = new Map<number, number[]>();
  for (const e of events) {
    if (e.name !== name || e.ts === undefined) continue;
    const list = byProcess.get(e.pid ?? 0) ?? [];
    list.push(e.ts);
    byProcess.set(e.pid ?? 0, list);
  }
  if (byProcess.size === 0)
    throw new Error(
      `The trace has no DrawFrame or ${COMMIT_EVENT} events (is the devtools.timeline category on?)`,
    );
  let frames = 0;
  let over = 0;
  let max = 0;
  for (const stamps of byProcess.values()) {
    stamps.sort((a, b) => a - b);
    frames += stamps.length;
    for (let i = 1; i < stamps.length; i++) {
      const interval =
        ((stamps[i] as number) - (stamps[i - 1] as number)) / 1000;
      max = Math.max(max, interval);
      if (interval > ms) over += 1;
    }
  }
  return { frames, over, max, fallback };
}
