// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "../src/ui/tooltip";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
function mount(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  mounted.push(() => act(() => root.unmount()));
  return host;
}
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const tip = (host: HTMLElement) => host.querySelector('[role="tooltip"]');

describe("F-319 tooltip", () => {
  it("F-717 QA-10: describe={false} shows the tooltip but adds no aria-describedby", () => {
    const host = mount(
      <Tooltip text="A long message" describe={false}>
        <button type="button">A long message</button>
      </Tooltip>,
    );
    const button = host.querySelector("button") as HTMLButtonElement;
    act(() => button.focus());
    expect(tip(host)?.textContent).toBe("A long message");
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });

  it("F-319 QA-10 WCAG 1.4.13: shows on focus at once, Escape hides it, and no description duplicates the accessible name", () => {
    const host = mount(
      <Tooltip text="Zoom in">
        <button type="button" aria-label="Zoom in">
          +
        </button>
      </Tooltip>,
    );
    const button = host.querySelector("button") as HTMLButtonElement;
    expect(tip(host)).toBeNull();
    act(() => button.focus());
    expect(tip(host)?.textContent).toBe("Zoom in");
    // the text is the name already: no aria-describedby
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    act(() => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(tip(host)).toBeNull();
  });

  it("F-319 QA-10: a tooltip whose text differs from the name (a shortcut) describes the button", () => {
    const host = mount(
      <Tooltip text="Fit view" shortcut="F">
        <button type="button" aria-label="Fit view">
          fit
        </button>
      </Tooltip>,
    );
    const button = host.querySelector("button") as HTMLButtonElement;
    act(() => button.focus());
    const shown = tip(host);
    expect(shown?.textContent).toBe("Fit view (F)");
    expect(button.getAttribute("aria-describedby")).toBe(shown?.id);
  });

  it("F-319 WCAG 1.4.13: hover shows it after 500 ms, and it stays while the pointer is over the tooltip itself", () => {
    vi.useFakeTimers();
    const host = mount(
      <Tooltip text="Port labels">
        <button type="button">Labels</button>
      </Tooltip>,
    );
    const anchor = host.querySelector(".tooltip-anchor") as HTMLElement;
    act(() => {
      anchor.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(tip(host)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(tip(host)).not.toBeNull();
    // leaving the button for the tooltip keeps it; leaving both hides it
    act(() => {
      anchor.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
      tip(host)?.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
      vi.advanceTimersByTime(300);
    });
    expect(tip(host)).not.toBeNull();
    act(() => {
      tip(host)?.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
      vi.advanceTimersByTime(300);
    });
    expect(tip(host)).toBeNull();
  });

  it("F-319 WCAG 1.4.13: Escape anywhere dismisses a tooltip shown by hover, while focus is elsewhere", () => {
    vi.useFakeTimers();
    const host = mount(
      <Tooltip text="Port labels">
        <button type="button">Labels</button>
      </Tooltip>,
    );
    const anchor = host.querySelector(".tooltip-anchor") as HTMLElement;
    act(() => {
      anchor.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
      vi.advanceTimersByTime(500);
    });
    expect(tip(host)).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(tip(host)).toBeNull();
  });

  it("UX-60 ADR 0126: delay={0} shows the tooltip at once on hover, with no timer", () => {
    vi.useFakeTimers();
    const host = mount(
      <Tooltip text="Delete project" delay={0}>
        <button type="button">x</button>
      </Tooltip>,
    );
    const anchor = host.querySelector(".tooltip-anchor") as HTMLElement;
    act(() => {
      anchor.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(tip(host)?.textContent).toBe("Delete project");
  });
});

describe("F-722 a tooltip after a click", () => {
  const button = (host: HTMLElement) =>
    host.querySelector("button") as HTMLButtonElement;
  const pointer = (host: HTMLElement, type: "mouseover" | "mouseout") =>
    act(() => {
      host
        .querySelector(".tooltip-anchor")
        ?.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    });

  it("F-722 UX-21: a click or Enter closes it, and it stays closed until the pointer has left or focus comes back", () => {
    vi.useFakeTimers();
    const host = mount(
      <Tooltip text="GitHub, up to date" describe={false} closeOnClick>
        <button type="button">GitHub</button>
      </Tooltip>,
    );
    // a click: the pointer is on it and the button takes the focus
    pointer(host, "mouseover");
    act(() => button(host).focus());
    expect(tip(host)).not.toBeNull();
    act(() => button(host).click());
    expect(tip(host)).toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(tip(host)).toBeNull();
    // the pointer leaves and comes back
    pointer(host, "mouseout");
    act(() => void vi.advanceTimersByTime(200));
    pointer(host, "mouseover");
    act(() => void vi.advanceTimersByTime(500));
    expect(tip(host)).not.toBeNull();
    // Enter on a focused button is a click
    pointer(host, "mouseout");
    act(() => button(host).click());
    expect(tip(host)).toBeNull();
    act(() => button(host).blur());
    act(() => button(host).focus());
    expect(tip(host)).not.toBeNull();
  });

  it("F-722 UX-21: a click before the hover delay ends cancels it", () => {
    vi.useFakeTimers();
    const host = mount(
      <Tooltip text="Settings" describe={false} closeOnClick>
        <button type="button">Settings</button>
      </Tooltip>,
    );
    pointer(host, "mouseover");
    act(() => button(host).click());
    act(() => void vi.advanceTimersByTime(1000));
    expect(tip(host)).toBeNull();
  });

  it("F-722 UX-21: without closeOnClick a click leaves it open, as for a tooltip that reports the click's result", () => {
    const host = mount(
      <Tooltip text="Snapshot" describe={false}>
        <button type="button">Refresh</button>
      </Tooltip>,
    );
    act(() => button(host).focus());
    act(() => button(host).click());
    expect(tip(host)).not.toBeNull();
  });
});

describe("F-319 tooltip in the window", () => {
  const pointer = (host: HTMLElement, type: "mouseover" | "mouseout") =>
    act(() => {
      host
        .querySelector(".tooltip-anchor")
        ?.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    });
  /** jsdom counts every focus as visible, so say which kind this one is. */
  const focus = (button: HTMLButtonElement, visible: boolean) => {
    const matches = button.matches.bind(button);
    vi.spyOn(button, "matches").mockImplementation((selector) =>
      selector === ":focus-visible" ? visible : matches(selector),
    );
    act(() => button.focus());
  };
  const mountButton = () => {
    const host = mount(
      <Tooltip text="Undo: Describe FASTQC" shortcut="Ctrl+Z">
        <button type="button">Undo</button>
      </Tooltip>,
    );
    return { host, button: host.querySelector("button") as HTMLButtonElement };
  };

  it("F-319 UX-21 QA-10: a top tooltip on a button at the top of the window is placed below it", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return this.classList.contains("tooltip")
          ? new DOMRect(0, 0, 238, 28)
          : new DOMRect(400, 5.5, 32, 32);
      },
    );
    const { host, button } = mountButton();
    act(() => button.focus());
    expect(tip(host)?.getAttribute("data-side")).toBe("bottom");
  });

  it("F-319 UX-21 QA-10: a mouse click's focus doesn't keep it open after the pointer leaves", () => {
    vi.useFakeTimers();
    const { host, button } = mountButton();
    pointer(host, "mouseover");
    act(() => void vi.advanceTimersByTime(500));
    focus(button, false);
    pointer(host, "mouseout");
    act(() => void vi.advanceTimersByTime(300));
    expect(tip(host)).toBeNull();
  });

  it("F-319 UX-21 QA-10: keyboard focus shows it at once, and the pointer leaving closes it", () => {
    vi.useFakeTimers();
    const { host, button } = mountButton();
    focus(button, true);
    expect(tip(host)).not.toBeNull();
    pointer(host, "mouseover");
    pointer(host, "mouseout");
    act(() => void vi.advanceTimersByTime(300));
    expect(tip(host)).toBeNull();
  });
});
