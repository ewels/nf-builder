// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Listbox } from "../src/ui/listbox";
import { click, press } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma", disabled: true },
  { value: "d", label: "Delta" },
];

function Harness({ onActivate }: { onActivate: (v: string) => void }) {
  const [value, setValue] = useState("a");
  return (
    <Listbox
      aria-labelledby="t"
      aria-describedby="n"
      options={OPTIONS}
      value={value}
      onChange={setValue}
      onActivate={onActivate}
    />
  );
}

function mount(onActivate = vi.fn()) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness onActivate={onActivate} />));
  mounted.push(() => act(() => root.unmount()));
  return document.querySelector('[role="listbox"]') as HTMLElement;
}
const selected = (box: HTMLElement) =>
  box.querySelector('[aria-selected="true"]')?.textContent;

describe("F-707 Listbox (QA-11)", () => {
  it("F-707 QA-11: a focusable listbox named and described by its owners, with the selection active", () => {
    const box = mount();
    expect(box.tabIndex).toBe(0);
    expect(box.getAttribute("aria-labelledby")).toBe("t");
    expect(box.getAttribute("aria-describedby")).toBe("n");
    expect(selected(box)).toBe("Alpha");
    expect(
      document.getElementById(box.getAttribute("aria-activedescendant") ?? "")
        ?.textContent,
    ).toBe("Alpha");
  });

  it("F-707 QA-11: arrows move the selection, skip disabled options and stop at the ends", () => {
    const box = mount();
    press(box, "ArrowDown");
    expect(selected(box)).toBe("Beta");
    press(box, "ArrowDown");
    expect(selected(box)).toBe("Delta");
    press(box, "ArrowDown");
    expect(selected(box)).toBe("Delta");
    press(box, "Home");
    expect(selected(box)).toBe("Alpha");
    press(box, "End");
    expect(selected(box)).toBe("Delta");
  });

  it("F-707 QA-11: typing selects the matching option", () => {
    const box = mount();
    press(box, "d");
    expect(selected(box)).toBe("Delta");
  });

  it("F-707 QA-11: Enter and a double-click activate the selected option; a click only selects", () => {
    const onActivate = vi.fn();
    const box = mount(onActivate);
    const event = press(box, "Enter");
    expect(event.defaultPrevented).toBe(true);
    expect(onActivate).toHaveBeenLastCalledWith("a");
    click(box.querySelector('[data-value="d"]') as Element);
    expect(selected(box)).toBe("Delta");
    expect(onActivate).toHaveBeenCalledTimes(1);
    act(() => {
      (box.querySelector('[data-value="b"]') as Element).dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true }),
      );
    });
    expect(onActivate).toHaveBeenLastCalledWith("b");
  });
});
