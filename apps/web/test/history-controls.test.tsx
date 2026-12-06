// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HistoryControlsView } from "../src/history/history-controls";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const none = { undo: null, redo: null, undoCount: 0, redoCount: 0 };
const noop = () => undefined;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

function mount(props: Partial<Parameters<typeof HistoryControlsView>[0]>) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <HistoryControlsView
        history={none}
        notice={null}
        apple={false}
        onUndo={noop}
        onRedo={noop}
        {...props}
      />,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  return host;
}

/** Each button's name, whether it is disabled, its shortcut and the tooltip it shows on focus. */
function buttons(host: HTMLElement) {
  return [...host.querySelectorAll<HTMLButtonElement>("button")].map((b) => {
    act(() => b.focus());
    const tip = document.querySelector('[role="tooltip"]')?.textContent;
    act(() => b.blur());
    return {
      name: b.getAttribute("aria-label"),
      disabled: b.disabled,
      keys: b.getAttribute("aria-keyshortcuts"),
      tip,
      icon: b.querySelector("svg") !== null,
    };
  });
}

describe("F-209 history controls", () => {
  it("F-209 UX-26 QA-11 F-713: Undo and Redo are icon buttons that name the top step and shortcut in the tooltip, are disabled with nothing to undo or redo, and a polite status carries the notice", () => {
    expect(buttons(mount({}))).toEqual([
      {
        name: "Undo",
        disabled: true,
        keys: "Control+Z",
        tip: undefined,
        icon: true,
      },
      {
        name: "Redo",
        disabled: true,
        keys: "Control+Shift+Z Control+Y",
        tip: undefined,
        icon: true,
      },
    ]);
    const host = mount({
      history: {
        undo: "Add call to ALIGN",
        redo: "Create process REPORT",
        undoCount: 2,
        redoCount: 1,
      },
      notice: "Undone: Connect reads",
      apple: true,
    });
    expect(buttons(host)).toEqual([
      {
        name: "Undo",
        disabled: false,
        keys: "Meta+Z",
        tip: "Undo: Add call to ALIGN (⌘Z)",
        icon: true,
      },
      {
        name: "Redo",
        disabled: false,
        keys: "Meta+Shift+Z",
        tip: "Redo: Create process REPORT (⇧⌘Z)",
        icon: true,
      },
    ]);
    expect(host.querySelector(".history-button")).not.toBeNull();
    const status = host.querySelector('[role="status"]');
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Undone: Connect reads");
    expect(status?.classList.contains("visually-hidden")).toBe(true);
  });
});
