// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IconButton } from "../src/ui/icon-button";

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
});

const icon = <svg aria-hidden="true" />;
const button = () => document.querySelector("button") as HTMLButtonElement;
const tooltip = () => document.querySelector('[role="tooltip"]');

describe("F-707 IconButton (QA-10)", () => {
  it("F-707 QA-10: a button named by aria-label, with no title and a decorative icon", () => {
    mount(<IconButton label="Refresh" icon={icon} />);
    expect(button().getAttribute("aria-label")).toBe("Refresh");
    expect(button().getAttribute("type")).toBe("button");
    expect(button().hasAttribute("title")).toBe(false);
    expect(button().className).toContain("icon-btn");
    expect(button().querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("F-707 QA-10: the tooltip shows the name on focus and goes on Escape", () => {
    mount(<IconButton label="Refresh" icon={icon} />);
    expect(tooltip()).toBeNull();
    act(() => button().focus());
    expect(tooltip()?.textContent).toBe("Refresh");
    // the name is the whole text, so the button isn't also described by it
    expect(button().hasAttribute("aria-describedby")).toBe(false);
    act(() => {
      button().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(tooltip()).toBeNull();
  });

  it("F-707 QA-10: a shortcut is appended to the tooltip and set as aria-keyshortcuts", () => {
    mount(<IconButton label="Fit view" shortcut="F" icon={icon} />);
    act(() => button().focus());
    expect(tooltip()?.textContent).toBe("Fit view (F)");
    expect(button().getAttribute("aria-keyshortcuts")).toBe("F");
    expect(button().getAttribute("aria-describedby")).toBe(tooltip()?.id);
  });

  it("F-707 QA-10: a tooltip text other than the name describes the button", () => {
    mount(
      <IconButton
        label="Upload files"
        tooltip="Choose a folder first"
        icon={icon}
      />,
    );
    act(() => button().focus());
    expect(tooltip()?.textContent).toBe("Choose a folder first");
    expect(button().getAttribute("aria-describedby")).toBe(tooltip()?.id);
  });

  it("F-707 QA-10: pressed, size, variant, side, disabled, click and ref pass through", () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    mount(
      <IconButton
        ref={ref}
        label="Toggle"
        icon={icon}
        pressed
        size="sm"
        variant="outline"
        tooltipSide="bottom"
        onClick={onClick}
      />,
    );
    expect(ref.current).toBe(button());
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().className).toContain("icon-btn-sm");
    expect(button().className).toContain("icon-btn-outline");
    act(() => button().click());
    expect(onClick).toHaveBeenCalledTimes(1);
    act(() => button().focus());
    expect(tooltip()?.getAttribute("data-side")).toBe("bottom");
  });

  it("F-707 QA-10: keeps the native disabled", () => {
    mount(<IconButton label="Upload" icon={icon} disabled />);
    expect(button().disabled).toBe(true);
  });
});
