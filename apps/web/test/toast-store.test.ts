import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearToasts,
  dismissToast,
  pauseToast,
  resumeToast,
  toast,
  toastStore,
} from "../src/ui/toast-store";

const texts = () => toastStore.getState().toasts.map((t) => t.text);

describe("F-319 toast store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearToasts();
  });
  afterEach(() => {
    clearToasts();
    vi.useRealTimers();
  });

  it("F-319 QA-10: at most 3 toasts show, the oldest dropped", () => {
    for (const n of [1, 2, 3, 4]) toast({ text: `t${n}` });
    expect(texts()).toEqual(["t2", "t3", "t4"]);
  });

  it("F-319 QA-10: the same key replaces the toast and changes its text, so it is announced again", () => {
    toast({ text: "Copied 1 node.", key: "copy" });
    const first = texts()[0];
    toast({ text: "Copied 1 node.", key: "copy" });
    expect(texts()).toHaveLength(1);
    expect(texts()[0]).not.toBe(first);
    expect(texts()[0]?.trim()).toBe("Copied 1 node.");
    toast({ text: "Copied 1 node.", key: "copy" });
    expect(texts()[0]).toBe(first);
  });

  it("F-319 QA-10: info and success last 6 s", () => {
    toast({ text: "a" });
    toast({ text: "b", tone: "success" });
    vi.advanceTimersByTime(5999);
    expect(texts()).toEqual(["a", "b"]);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it("F-319 QA-10: errors last 10 s", () => {
    toast({ text: "bad", tone: "error" });
    vi.advanceTimersByTime(9999);
    expect(texts()).toEqual(["bad"]);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it("F-319 QA-10 WCAG 2.2.1: a timer pauses while hovered or focused and resumes with what was left", () => {
    const id = toast({ text: "a" });
    vi.advanceTimersByTime(4000);
    pauseToast(id);
    vi.advanceTimersByTime(60000);
    expect(texts()).toEqual(["a"]);
    resumeToast(id);
    vi.advanceTimersByTime(1999);
    expect(texts()).toEqual(["a"]);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it("F-319 QA-10: dismissToast removes a toast", () => {
    const id = toast({ text: "a" });
    dismissToast(id);
    expect(texts()).toEqual([]);
  });
});
