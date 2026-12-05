// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Combobox,
  type ComboboxProps,
  highlightMatch,
} from "../src/ui/combobox";
import type { SelectOption } from "../src/ui/listbox";
import { click, press } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const ALL: SelectOption[] = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
];

type Extra = Partial<Omit<ComboboxProps, "aria-label" | "aria-labelledby">>;
function Harness({ initial = "", ...extra }: { initial?: string } & Extra) {
  const [text, setText] = useState(initial);
  return (
    <Combobox
      aria-label="Find"
      listLabel="Matches"
      inputValue={text}
      onInputChange={setText}
      options={ALL}
      onPick={() => {}}
      {...extra}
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
const input = () =>
  document.querySelector('[role="combobox"]') as HTMLInputElement;
const list = () => document.querySelector('[role="listbox"]') as HTMLElement;
const active = () =>
  document.getElementById(input().getAttribute("aria-activedescendant") ?? "")
    ?.textContent;
const type = (text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("F-707 Combobox (QA-10)", () => {
  it("F-707 QA-10: an ARIA 1.2 combobox with list autocomplete, named, controlling a named listbox", () => {
    mount(<Harness />);
    expect(input().getAttribute("aria-autocomplete")).toBe("list");
    expect(input().getAttribute("aria-label")).toBe("Find");
    expect(input().getAttribute("aria-controls")).toBe(list().id);
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(list().getAttribute("aria-label")).toBe("Matches");
  });

  it("F-707 QA-10: typing opens the list with the first option active", () => {
    mount(<Harness />);
    type("a");
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(active()).toBe("Alpha");
  });

  it("F-707 QA-10: ArrowDown opens, then moves without wrapping; ArrowUp stops at the first", () => {
    mount(<Harness />);
    press(input(), "ArrowDown");
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(active()).toBe("Alpha");
    press(input(), "ArrowDown");
    press(input(), "ArrowDown");
    press(input(), "ArrowDown");
    expect(active()).toBe("Gamma");
    press(input(), "ArrowUp");
    press(input(), "ArrowUp");
    press(input(), "ArrowUp");
    expect(active()).toBe("Alpha");
  });

  it("F-707 QA-10: Alt+ArrowDown opens and Alt+ArrowUp closes", () => {
    mount(<Harness />);
    press(input(), "ArrowDown", { altKey: true });
    expect(input().getAttribute("aria-expanded")).toBe("true");
    press(input(), "ArrowUp", { altKey: true });
    expect(input().getAttribute("aria-expanded")).toBe("false");
  });

  it("F-707 QA-10: the active option carries aria-selected", () => {
    mount(<Harness />);
    press(input(), "ArrowDown");
    press(input(), "ArrowDown");
    const selected = [...list().querySelectorAll('[role="option"]')].filter(
      (o) => o.getAttribute("aria-selected") === "true",
    );
    expect(selected.map((o) => o.textContent)).toEqual(["Beta"]);
  });

  it("F-707 QA-10: Enter picks the active option and never submits", () => {
    const onPick = vi.fn();
    const onSubmit = vi.fn((e: { preventDefault(): void }) =>
      e.preventDefault(),
    );
    mount(
      <form onSubmit={onSubmit}>
        <Harness onPick={onPick} />
      </form>,
    );
    press(input(), "ArrowDown");
    press(input(), "ArrowDown");
    const event = press(input(), "Enter");
    expect(event.defaultPrevented).toBe(true);
    expect(onPick).toHaveBeenCalledWith(ALL[1]);
  });

  it("F-707 QA-10: clicking an option picks it", () => {
    const onPick = vi.fn();
    mount(<Harness onPick={onPick} alwaysOpen />);
    click(list().querySelectorAll('[role="option"]')[2] as Element);
    expect(onPick).toHaveBeenCalledWith(ALL[2]);
  });

  it("F-707 QA-10: Escape closes an open list, then clears the text, then propagates", () => {
    const parentKey = vi.fn();
    mount(
      // biome-ignore lint/a11y/noStaticElementInteractions: a stand-in for a dialog
      <div onKeyDown={(e) => parentKey(e.key)}>
        <Harness initial="be" />
      </div>,
    );
    type("bet");
    expect(input().getAttribute("aria-expanded")).toBe("true");
    press(input(), "Escape");
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(input().value).toBe("bet");
    press(input(), "Escape");
    expect(input().value).toBe("");
    expect(parentKey).not.toHaveBeenCalled();
    press(input(), "Escape");
    expect(parentKey).toHaveBeenCalledWith("Escape");
  });

  it("F-707 QA-10: alwaysOpen shows the list at once and Escape clears the text without closing it", () => {
    mount(<Harness alwaysOpen initial="x" />);
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(list().hidden).toBe(false);
    press(input(), "Escape");
    expect(input().value).toBe("");
    expect(list().hidden).toBe(false);
  });

  it("F-707 QA-10: the count is announced in a polite live region", () => {
    mount(<Harness alwaysOpen />);
    const live = document.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live.textContent).toBe("3 results");
  });

  it("F-707 QA-10: an empty list shows the empty text, loading shows a status, an error offers Retry", () => {
    const onRetry = vi.fn();
    mount(<Harness alwaysOpen options={[]} emptyText={<p>Nothing here.</p>} />);
    expect(document.body.textContent).toContain("Nothing here.");
    document.body.replaceChildren();
    mount(<Harness alwaysOpen options={[]} status="loading" />);
    expect(document.body.textContent).toContain("Loading");
    document.body.replaceChildren();
    mount(
      <Harness
        alwaysOpen
        options={[]}
        status="error"
        errorText="Offline."
        onRetry={onRetry}
      />,
    );
    expect(document.body.textContent).toContain("Offline.");
    click(document.querySelector("button") as Element);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("F-707 QA-10: highlightMatch wraps each query word in <mark>", () => {
    const host = mount(<p>{highlightMatch("Add a Directive", "dir a")}</p>);
    expect(
      [...host.querySelectorAll("mark")].map((m) => m.textContent),
    ).toEqual(["A", "a", "Dir"]);
    expect(host.textContent).toBe("Add a Directive");
  });
});
