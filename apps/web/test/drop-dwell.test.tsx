// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DROP_ADD_DELAY_MS, useDropDwell } from "../src/canvas/use-drop-dwell";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function Probe({ target }: { target: string | null }) {
  return <p>{useDropDwell(target) ?? "none"}</p>;
}

/** Mounts a probe that shows what the hook returns; `set` gives it a target. */
function probe() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return {
    set: (target: string | null) =>
      act(() => root.render(<Probe target={target} />)),
    text: () => host.textContent,
  };
}

describe("F-320 useDropDwell", () => {
  it("F-320 UX-25: the offer shows after 1000 ms on one node, resets on another node or near a handle", () => {
    vi.useFakeTimers();
    expect(DROP_ADD_DELAY_MS).toBe(1000);
    const p = probe();
    p.set("a");
    act(() => vi.advanceTimersByTime(999));
    expect(p.text()).toBe("none");
    act(() => vi.advanceTimersByTime(1));
    expect(p.text()).toBe("a");
    // another node: the wait starts again
    p.set("b");
    expect(p.text()).toBe("none");
    act(() => vi.advanceTimersByTime(600));
    p.set("a");
    act(() => vi.advanceTimersByTime(600));
    expect(p.text()).toBe("none");
    act(() => vi.advanceTimersByTime(400));
    expect(p.text()).toBe("a");
    // near a handle (no target) clears it, and coming back waits again
    p.set(null);
    expect(p.text()).toBe("none");
    p.set("a");
    act(() => vi.advanceTimersByTime(999));
    expect(p.text()).toBe("none");
  });
});
