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
