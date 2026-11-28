// The toast store (F-319, UX-05, QA-10): transient messages for explicit outcomes. Persistent states stay in place.
import { createStore } from "zustand/vanilla";

export type ToastTone = "info" | "success" | "error";

export interface ToastInput {
  readonly text: string;
  readonly tone?: ToastTone;
  /** A repeat of the same key replaces the toast and is announced again. */
  readonly key?: string;
  readonly action?: { readonly label: string; run(): void };
}

export interface Toast {
  readonly id: string;
  readonly key: string | null;
  readonly text: string;
  readonly tone: ToastTone;
  readonly action?: { readonly label: string; run(): void };
}

export const MAX_TOASTS = 3;
const DURATION_MS: Record<ToastTone, number> = {
  info: 6000,
  success: 6000,
  error: 10000,
};

export const toastStore = createStore<{ readonly toasts: readonly Toast[] }>()(
  () => ({ toasts: [] }),
);

interface Timer {
  handle: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}
const timers = new Map<string, Timer>();
let counter = 0;

function stop(id: string): void {
  const timer = timers.get(id);
  if (timer?.handle != null) clearTimeout(timer.handle);
  timers.delete(id);
}

function start(id: string, remaining: number): void {
  const timer: Timer = {
    handle: setTimeout(() => dismissToast(id), remaining),
    remaining,
    startedAt: Date.now(),
  };
  timers.set(id, timer);
}

/** Shows a toast and returns its id. At most three show; the oldest is dropped. */
export function toast(input: ToastInput): string {
  const tone = input.tone ?? "info";
  const key = input.key ?? null;
  const id = `toast-${++counter}`;
  const before = toastStore.getState().toasts;
  const same = key === null ? undefined : before.find((t) => t.key === key);
  // the same text again is announced only when it differs, so a trailing no-break space alternates
  const text =
    same !== undefined && same.text === input.text
      ? `${input.text} `
      : input.text;
  if (same !== undefined) stop(same.id);
  const next: Toast = { id, key, text, tone, action: input.action };
  const kept = before.filter((t) => t !== same);
  const all = [...kept, next];
  for (const dropped of all.slice(0, Math.max(0, all.length - MAX_TOASTS)))
    stop(dropped.id);
  toastStore.setState({ toasts: all.slice(-MAX_TOASTS) });
  start(id, DURATION_MS[tone]);
  return id;
}

export function dismissToast(id: string): void {
  stop(id);
  toastStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function clearToasts(): void {
  for (const id of [...timers.keys()]) stop(id);
  toastStore.setState({ toasts: [] });
}

/** Holds a toast's timer while it is hovered or focused (WCAG 2.2.1). */
export function pauseToast(id: string): void {
  const timer = timers.get(id);
  if (timer?.handle == null) return;
  clearTimeout(timer.handle);
  timer.handle = null;
  timer.remaining = Math.max(
    0,
    timer.remaining - (Date.now() - timer.startedAt),
  );
}

export function resumeToast(id: string): void {
  const timer = timers.get(id);
  if (timer === undefined || timer.handle !== null) return;
  start(id, timer.remaining);
}
