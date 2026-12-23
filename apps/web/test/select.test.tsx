// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Select, type SelectOption } from "../src/ui/select";
import {
  click,
  listOf,
  openSelect,
  optionValues,
  pickOption,
  press,
} from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
function mount(ui: React.ReactElement): HTMLElement {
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

const OPTIONS: SelectOption[] = [
  { value: "", label: "Top level" },
  { value: "a", label: "Alpha", description: "first" },
  { value: "b", label: "Beta", disabled: true },
  { value: "c", label: "Gamma" },
  { value: "d", label: "Delta" },
];

function Harness(props: {
  initial?: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  disabled?: boolean;
  extra?: Record<string, unknown>;
}) {
  const [value, setValue] = useState(props.initial ?? "a");
  return (
    <Select
      aria-label="Pick one"
      value={value}
      options={OPTIONS}
      readOnly={props.readOnly}
      disabled={props.disabled}
      onChange={(v) => {
        setValue(v);
        props.onChange?.(v);
      }}
      {...props.extra}
    />
  );
}
const trigger = () =>
  document.querySelector('[role="combobox"]') as HTMLButtonElement;
const list = () => listOf(trigger());
const active = () =>
  document.getElementById(trigger().getAttribute("aria-activedescendant") ?? "")
    ?.textContent;

describe("F-707 Select (QA-10)", () => {
  it("F-707 QA-10: the trigger is a combobox for a listbox, and the options stay mounted while closed", () => {
    mount(<Harness />);
    const t = trigger();
    expect(t.getAttribute("aria-haspopup")).toBe("listbox");
    expect(t.getAttribute("aria-expanded")).toBe("false");
    expect(t.getAttribute("aria-activedescendant")).toBeNull();
    expect(t.getAttribute("aria-label")).toBe("Pick one");
    expect(t.getAttribute("data-value")).toBe("a");
    expect(t.textContent).toContain("Alpha");
    expect(list().getAttribute("role")).toBe("listbox");
    expect(list().hidden).toBe(true);
    expect(optionValues(t)).toEqual(["", "a", "b", "c", "d"]);
  });

  it("F-707 QA-10: the listbox is named only while open", () => {
    mount(<Harness />);
    expect(list().getAttribute("aria-label")).toBeNull();
    press(trigger(), "Enter");
    expect(list().getAttribute("aria-label")).toBe("Pick one");
    expect(list().hidden).toBe(false);
  });

  it("F-707 QA-10: Enter, Space and Alt+ArrowDown open with the selected option active", () => {
    for (const [k, init] of [
      ["Enter", {}],
      [" ", {}],
      ["ArrowDown", { altKey: true }],
    ] as const) {
      mount(<Harness />);
      press(trigger(), k, init);
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
      expect(active()).toBe("Alpha" + "first");
      document.body.replaceChildren();
    }
  });

  it("F-707 QA-10: arrows skip disabled options, Home and End jump", () => {
    mount(<Harness />);
    press(trigger(), "Enter");
    press(trigger(), "ArrowDown");
    expect(active()).toBe("Gamma");
    press(trigger(), "End");
    expect(active()).toBe("Delta");
    press(trigger(), "ArrowDown");
    expect(active()).toBe("Delta");
    press(trigger(), "Home");
    expect(active()).toBe("Top level");
    press(trigger(), "ArrowDown");
    press(trigger(), "ArrowUp");
    expect(active()).toBe("Top level");
  });

  it("F-707 QA-10: typing jumps to the matching option", () => {
    mount(<Harness />);
    press(trigger(), "d");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(active()).toBe("Delta");
    // a pause of over 500 ms starts a new prefix
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.advanceTimersByTime(600);
    press(trigger(), "g");
    vi.useRealTimers();
    expect(active()).toBe("Gamma");
  });

  it("F-707 QA-10: Enter chooses once and closes", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    press(trigger(), "Enter");
    press(trigger(), "ArrowDown");
    press(trigger(), "Enter");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("c");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().getAttribute("data-value")).toBe("c");
  });

  it("F-707 QA-10: Escape closes with the value unchanged and focus on the trigger", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    trigger().focus();
    press(trigger(), "Enter");
    press(trigger(), "ArrowDown");
    press(trigger(), "Escape");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger());
  });

  it("F-707 QA-10: Escape and Enter reach neither a dialog nor a form around it", () => {
    const parentKey = vi.fn();
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    const host = mount(
      <form onKeyDown={(e) => parentKey(e.key)} onSubmit={submit}>
        <Harness />
        <button type="submit">Go</button>
      </form>,
    );
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    press(trigger(), "Enter");
    press(trigger(), "Escape");
    press(trigger(), "Enter");
    press(trigger(), "Enter");
    document.removeEventListener("keydown", outer);
    expect(host.querySelector("form")).not.toBeNull();
    expect(parentKey).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it("F-707 QA-10: Escape on a closed Select propagates, so a dialog still closes", () => {
    const parentKey = vi.fn();
    mount(
      // biome-ignore lint/a11y/noStaticElementInteractions: a stand-in for a dialog
      <div onKeyDown={(e) => parentKey(e.key)}>
        <Harness />
      </div>,
    );
    press(trigger(), "Escape");
    expect(parentKey).toHaveBeenCalledWith("Escape");
  });

  it("F-707 QA-10: clicking an option chooses it and returns focus to the trigger", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    pickOption(trigger(), "d");
    expect(onChange).toHaveBeenCalledWith("d");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  it("F-707 QA-10: a disabled option can't be chosen by click", () => {
    const onChange = vi.fn();
    mount(<Harness onChange={onChange} />);
    openSelect(trigger());
    click(list().querySelector('[data-value="b"]') as Element);
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
  });

  it("F-707 QA-10: a press outside closes it", () => {
    mount(<Harness />);
    openSelect(trigger());
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("F-707 QA-10: the chosen option has aria-selected and a check", () => {
    mount(<Harness />);
    const chosen = [...list().querySelectorAll('[role="option"]')].filter(
      (o) => o.getAttribute("aria-selected") === "true",
    );
    expect(chosen.map((o) => o.getAttribute("data-value"))).toEqual(["a"]);
    expect(chosen[0]?.querySelector("svg")).not.toBeNull();
    expect(
      list().querySelector('[data-value="b"]')?.getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("F-707 QA-10: disabled is not focusable and never opens", () => {
    mount(<Harness disabled />);
    expect(trigger().disabled).toBe(true);
  });

  it("F-707 QA-10: read-only is focusable, marked and never opens", () => {
    mount(<Harness readOnly />);
    expect(trigger().disabled).toBe(false);
    expect(trigger().getAttribute("aria-readonly")).toBe("true");
    press(trigger(), "Enter");
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("F-707 QA-10: id, labelledby, describedby, invalid and data-field reach the trigger", () => {
    mount(
      <>
        <span id="lbl">Version</span>
        <Select
          aria-labelledby="lbl"
          id="the-id"
          aria-describedby="help"
          aria-invalid
          aria-required
          data-field="x.y"
          value="a"
          options={OPTIONS}
          onChange={() => {}}
        />
      </>,
    );
    const t = trigger();
    expect(t.id).toBe("the-id");
    expect(t.getAttribute("aria-labelledby")).toBe("lbl");
    expect(t.getAttribute("aria-describedby")).toBe("help");
    expect(t.getAttribute("aria-invalid")).toBe("true");
    expect(t.getAttribute("aria-required")).toBe("true");
    expect(t.getAttribute("data-field")).toBe("x.y");
  });

  it("F-707 QA-10: a value with no option shows the placeholder", () => {
    mount(
      <Select
        aria-label="P"
        value=""
        placeholder="Choose"
        options={[{ value: "a", label: "A" }]}
        onChange={() => {}}
      />,
    );
    expect(trigger().textContent).toContain("Choose");
  });

  it("F-707 QA-10: options in groups show their group heading", () => {
    mount(
      <Select
        aria-label="G"
        value="a"
        options={[
          { value: "a", label: "A", group: "One" },
          { value: "b", label: "B", group: "Two" },
        ]}
        onChange={() => {}}
      />,
    );
    expect(list().textContent).toContain("One");
    expect(list().textContent).toContain("Two");
  });

  it("F-721 FI-13: renderLabel draws an option in the trigger and in the list", () => {
    mount(
      <Select
        aria-label="R"
        value="a"
        options={[
          { value: "a", label: "reads" },
          { value: "b", label: "genome" },
        ]}
        renderLabel={(option) => (
          <span data-drawn>{`${option.label} Path`}</span>
        )}
        onChange={() => {}}
      />,
    );
    expect(trigger().querySelector("[data-drawn]")?.textContent).toBe(
      "reads Path",
    );
    openSelect(trigger());
    expect(
      [...list().querySelectorAll("[data-drawn]")].map((e) => e.textContent),
    ).toEqual(["reads Path", "genome Path"]);
  });
});
