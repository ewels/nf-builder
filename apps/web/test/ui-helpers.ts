// Helpers for unit tests of the shared controls (F-707): they reach a Select, Listbox or Segmented by role, as a user
// does, so a test doesn't depend on how the markup is built.
import { act } from "react";

export function click(el: Element): void {
  act(() => {
    el.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
}

export function press(
  el: Element,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
}

/** The popup list a Select trigger controls. */
export function listOf(trigger: Element): HTMLElement {
  const id = trigger.getAttribute("aria-controls");
  const list = id === null ? null : document.getElementById(id);
  if (list === null) throw new Error("the trigger controls no listbox");
  return list;
}

export function openSelect(trigger: Element): void {
  if (trigger.getAttribute("aria-expanded") !== "true") click(trigger);
}

/** Opens the Select if needed and clicks the option with this `value` (or this exact label). */
export function pickOption(
  trigger: Element,
  option: string | { readonly label: string },
): void {
  openSelect(trigger);
  const found = [...listOf(trigger).querySelectorAll('[role="option"]')].find(
    (o) =>
      typeof option === "string"
        ? o.getAttribute("data-value") === option
        : o.textContent?.trim() === option.label,
  );
  if (found === undefined)
    throw new Error(`no option ${JSON.stringify(option)}`);
  click(found);
}

/** The values of a Select's options, in order, open or not. */
export function optionValues(trigger: Element): string[] {
  return [...listOf(trigger).querySelectorAll('[role="option"]')].map(
    (o) => o.getAttribute("data-value") ?? "",
  );
}

/** Clicks the segment with this accessible name in a segmented control. */
export function checkSegment(group: Element, name: string): void {
  const seg = [...group.querySelectorAll('[role="radio"], [role="tab"]')].find(
    (s) => (s.getAttribute("aria-label") ?? s.textContent?.trim()) === name,
  );
  if (seg === undefined) throw new Error(`no segment ${name}`);
  click(seg);
}
