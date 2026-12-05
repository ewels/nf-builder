// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Segmented } from "../src/ui/segmented";
import { checkSegment, press } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const OPTIONS = [
  { value: "g", label: "Graph", shortcut: "G" },
  { value: "s", label: "Split", shortcut: "S" },
  { value: "c", label: "Code", shortcut: "C" },
];

function Harness({
  semantics,
  onChange,
}: {
  semantics?: "radio" | "tabs";
  onChange?: (v: string) => void;
}) {
  const [value, setValue] = useState("s");
  return (
    <Segmented
      aria-label="View mode"
      data-field="x.mode"
      semantics={semantics}
      options={OPTIONS}
      value={value}
      idOf={(v) => `seg-${v}`}
      panelIdOf={(v) => `panel-${v}`}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}
function mount(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  mounted.push(() => act(() => root.unmount()));
  return host;
}
const group = () => document.querySelector(".seg") as HTMLElement;
const buttons = () => [
  ...document.querySelectorAll<HTMLButtonElement>("button"),
];

describe("F-707 Segmented (QA-10)", () => {
  it("F-707 QA-10: a radio group of radios with aria-checked, a roving tab stop, ids, shortcuts and titles", () => {
    mount(<Harness />);
    expect(group().getAttribute("role")).toBe("radiogroup");
    expect(group().getAttribute("aria-label")).toBe("View mode");
    expect(group().getAttribute("data-field")).toBe("x.mode");
    expect(buttons().map((b) => b.getAttribute("role"))).toEqual([
      "radio",
      "radio",
      "radio",
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(buttons().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    expect(buttons().map((b) => b.id)).toEqual(["seg-g", "seg-s", "seg-c"]);
    expect(buttons().map((b) => b.getAttribute("aria-keyshortcuts"))).toEqual([
      "G",
      "S",
      "C",
    ]);
    expect(buttons().map((b) => b.title)).toEqual([
      "Graph (G)",
      "Split (S)",
      "Code (C)",
    ]);
  });

  it("F-707 QA-10: arrows move, select and focus, wrapping; Home and End jump", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    press(buttons()[1] as Element, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith("c");
    expect(document.activeElement?.id).toBe("seg-c");
    press(buttons()[2] as Element, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith("g");
    press(buttons()[0] as Element, "ArrowLeft");
    expect(onChange).toHaveBeenLastCalledWith("c");
    press(buttons()[2] as Element, "Home");
    expect(onChange).toHaveBeenLastCalledWith("g");
    press(buttons()[0] as Element, "End");
    expect(onChange).toHaveBeenLastCalledWith("c");
  });

  it("F-707 QA-10: a click selects", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    checkSegment(group(), "Code");
    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("F-707 QA-10 ADR 0100: tabs semantics gives a tablist of tabs with aria-selected and aria-controls", () => {
    mount(<Harness semantics="tabs" />);
    expect(group().getAttribute("role")).toBe("tablist");
    expect(buttons().map((b) => b.getAttribute("role"))).toEqual([
      "tab",
      "tab",
      "tab",
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-controls"))).toEqual([
      "panel-g",
      "panel-s",
      "panel-c",
    ]);
    expect(buttons()[0]?.hasAttribute("aria-checked")).toBe(false);
  });

  it("F-707 QA-10: a value that matches no option leaves the first enabled option as the tab stop", () => {
    mount(
      <Segmented
        aria-label="View mode"
        options={[
          { value: "g", label: "Graph", disabled: true },
          { value: "s", label: "Split" },
          { value: "c", label: "Code" },
        ]}
        value="none"
        onChange={() => undefined}
      />,
    );
    expect(buttons().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("F-707 QA-10 ADR 0100: tabs semantics moves on left and right only; radios keep all four arrows", () => {
    const tabsChange = vi.fn();
    mount(<Harness semantics="tabs" onChange={tabsChange} />);
    press(buttons()[1] as Element, "ArrowDown");
    press(buttons()[1] as Element, "ArrowUp");
    expect(tabsChange).not.toHaveBeenCalled();
    press(buttons()[1] as Element, "ArrowRight");
    expect(tabsChange).toHaveBeenLastCalledWith("c");
    document.body.replaceChildren();
    const radioChange = vi.fn();
    mount(<Harness onChange={radioChange} />);
    press(buttons()[1] as Element, "ArrowDown");
    expect(radioChange).toHaveBeenLastCalledWith("c");
  });
});
