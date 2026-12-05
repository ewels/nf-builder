// Keyboard logic shared by the Select, Listbox and Combobox (F-707, QA-10): which option is active after a key, what a
// typed prefix matches, and what a key does on a select-only combobox (WAI-ARIA APG 1.2). Pure, so it is unit tested
// without a DOM.

export interface KeyOption {
  readonly label: string;
  readonly disabled?: boolean;
}

export type ListMove =
  | "next"
  | "previous"
  | "first"
  | "last"
  | "pageDown"
  | "pageUp";

const PAGE = 10;

const enabled = (options: readonly KeyOption[], i: number): boolean =>
  i >= 0 && i < options.length && options[i]?.disabled !== true;

function firstEnabled(options: readonly KeyOption[]): number {
  return options.findIndex((_, i) => enabled(options, i));
}

function lastEnabled(options: readonly KeyOption[]): number {
  for (let i = options.length - 1; i >= 0; i--)
    if (enabled(options, i)) return i;
  return -1;
}

/** The index to make active after `move`, skipping disabled options; -1 when none is enabled. */
export function moveActive(
  options: readonly KeyOption[],
  from: number,
  move: ListMove,
  wrap = false,
): number {
  if (move === "first") return firstEnabled(options);
  if (move === "last") return lastEnabled(options);
  if (move === "next" || move === "pageDown") {
    if (from < 0 && move === "next") return firstEnabled(options);
    let steps = move === "next" ? 1 : PAGE;
    let at = from;
    for (let i = from + 1; i < options.length && steps > 0; i++) {
      if (!enabled(options, i)) continue;
      at = i;
      steps--;
    }
    if (at === from && wrap && move === "next") return firstEnabled(options);
    return at < 0 ? firstEnabled(options) : at;
  }
  // previous, pageUp
  if (from < 0)
    return move === "previous" ? lastEnabled(options) : firstEnabled(options);
  let steps = move === "previous" ? 1 : PAGE;
  let at = from;
  for (let i = from - 1; i >= 0 && steps > 0; i--) {
    if (!enabled(options, i)) continue;
    at = i;
    steps--;
  }
  if (at === from && wrap && move === "previous") return lastEnabled(options);
  return at;
}

/**
 * The option a typed `buffer` selects: a case-insensitive prefix, searched from `from` (so a growing prefix stays on its
 * match). One letter typed again and again cycles through the options that start with it. -1 when nothing matches.
 */
export function typeaheadMatch(
  options: readonly KeyOption[],
  from: number,
  buffer: string,
): number {
  if (buffer === "") return -1;
  const text = buffer.toLowerCase();
  const repeated = text.length > 1 && [...text].every((c) => c === text[0]);
  const needle = repeated ? (text[0] as string) : text;
  const start = repeated || text.length === 1 ? from + 1 : Math.max(from, 0);
  const n = options.length;
  for (let k = 0; k < n; k++) {
    const i = (((start + k) % n) + n) % n;
    const option = options[i];
    if (
      option &&
      !option.disabled &&
      option.label.toLowerCase().startsWith(needle)
    )
      return i;
  }
  return -1;
}

/** Collects typed characters; the buffer starts again after `timeoutMs` without a key. */
export function createTypeahead(timeoutMs = 500): {
  push(key: string, now: number): string;
  reset(): void;
} {
  let buffer = "";
  let last = Number.NEGATIVE_INFINITY;
  return {
    push(key, now) {
      if (now - last > timeoutMs) buffer = "";
      last = now;
      buffer += key;
      return buffer;
    },
    reset() {
      buffer = "";
      last = Number.NEGATIVE_INFINITY;
    },
  };
}

export type SelectKeyAction =
  | { kind: "open"; active: "selected" | "first" | "last" }
  | { kind: "move"; move: ListMove }
  | { kind: "choose"; thenTab?: boolean }
  | { kind: "close" }
  | { kind: "type"; char: string }
  | null;

/** What a key does on a select-only combobox, closed or open; `typing` is true while a type-ahead buffer is live. */
export function selectKeyAction(
  e: {
    key: string;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  },
  open: boolean,
  typing: boolean,
): SelectKeyAction {
  if (e.ctrlKey || e.metaKey) return null;
  const printable = e.key.length === 1 && !e.altKey;
  if (!open) {
    switch (e.key) {
      case "Enter":
      case "ArrowDown":
      case "ArrowUp":
        return { kind: "open", active: "selected" };
      case " ":
        return typing
          ? { kind: "type", char: " " }
          : { kind: "open", active: "selected" };
      case "Home":
        return { kind: "open", active: "first" };
      case "End":
        return { kind: "open", active: "last" };
      default:
        return printable ? { kind: "type", char: e.key } : null;
    }
  }
  switch (e.key) {
    case "ArrowDown":
      return { kind: "move", move: "next" };
    case "ArrowUp":
      return e.altKey ? { kind: "choose" } : { kind: "move", move: "previous" };
    case "Home":
      return { kind: "move", move: "first" };
    case "End":
      return { kind: "move", move: "last" };
    case "PageDown":
      return { kind: "move", move: "pageDown" };
    case "PageUp":
      return { kind: "move", move: "pageUp" };
    case "Enter":
      return { kind: "choose" };
    case " ":
      return typing ? { kind: "type", char: " " } : { kind: "choose" };
    case "Tab":
      return { kind: "choose", thenTab: true };
    case "Escape":
      return { kind: "close" };
    default:
      return printable ? { kind: "type", char: e.key } : null;
  }
}
