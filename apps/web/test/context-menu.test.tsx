// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu, type MenuAction } from "../src/ui/context-menu";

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

const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
  act(() => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: k, bubbles: true, ...init }),
    );
  });
const items = () => [
  ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];
const menu = () => document.querySelector('[role="menu"]') as HTMLElement;

function setup(over: { items?: MenuAction[] } = {}) {
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const run = [vi.fn(), vi.fn(), vi.fn()];
  const onClose = vi.fn();
  const list: MenuAction[] = over.items ?? [
    { id: "a", label: "Alpha", run: run[0] as () => void },
    {
      id: "b",
      label: "Beta",
      disabled: "Beta is off.",
      run: run[1] as () => void,
    },
    { id: "c", label: "Gamma", shortcut: "Del", run: run[2] as () => void },
  ];
  mount(<ContextMenu items={list} at={{ x: 10, y: 20 }} onClose={onClose} />);
  return { opener, run, onClose };
}

describe("F-319 context menu", () => {
  it("F-319 UX-70 QA-11: arrow keys, Home and End move focus, Enter runs, Escape restores focus to the opener", () => {
    const { opener, run, onClose } = setup();
    expect(
      items().map((i) => i.querySelector(".context-menu-label")?.textContent),
    ).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(document.activeElement).toBe(items()[0]);
    key(menu(), "ArrowDown");
    expect(document.activeElement).toBe(items()[1]);
    key(menu(), "ArrowDown");
    key(menu(), "ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
    key(menu(), "ArrowUp");
    expect(document.activeElement).toBe(items()[2]);
    key(menu(), "Home");
    expect(document.activeElement).toBe(items()[0]);
    key(menu(), "End");
    expect(document.activeElement).toBe(items()[2]);
    key(menu(), "Enter");
    expect(run[2]).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    key(menu(), "Escape");
    expect(onClose).toHaveBeenCalledTimes(2);
    // unmounting returns focus to the opener
    for (const unmount of mounted.splice(0)) unmount();
    expect(document.activeElement).toBe(opener);
  });

  it("F-319 UX-70: Space runs the focused item; a click outside closes", () => {
    const { run, onClose } = setup();
    key(menu(), " ");
    expect(run[0]).toHaveBeenCalledOnce();
    act(() => {
      document.body.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("F-319 UX-70 QA-11: disabled items are focusable with their reason and don't run", () => {
    const { run } = setup();
    key(menu(), "ArrowDown");
    const beta = items()[1] as HTMLElement;
    expect(document.activeElement).toBe(beta);
    expect(beta.getAttribute("aria-disabled")).toBe("true");
    const described = beta.getAttribute("aria-describedby");
    expect(document.getElementById(described ?? "")?.textContent).toBe(
      "Beta is off.",
    );
    key(menu(), "Enter");
    act(() => beta.click());
    expect(run[1]).not.toHaveBeenCalled();
  });

  it("F-319 UX-70: the menu is named, stays inside the viewport, and an item that removes its target returns focus to the fallback", () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({
        width: 200,
        height: 100,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 200,
        bottom: 100,
        toJSON: () => ({}),
      });
    const fallback = document.createElement("div");
    fallback.tabIndex = -1;
    document.body.append(fallback);
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();
    mount(
      <ContextMenu
        label="Canvas actions"
        items={[{ id: "d", label: "Delete", removes: true, run: () => {} }]}
        at={{ x: window.innerWidth - 10, y: window.innerHeight - 10 }}
        onClose={onClose}
        fallbackFocus={() => fallback}
      />,
    );
    expect(menu().getAttribute("aria-label")).toBe("Canvas actions");
    expect(Number.parseInt(menu().style.left, 10)).toBe(
      window.innerWidth - 208,
    );
    expect(Number.parseInt(menu().style.top, 10)).toBe(
      window.innerHeight - 108,
    );
    key(menu(), "Enter");
    // the opener goes with the target: focus must not fall to the body
    opener.remove();
    for (const unmount of mounted.splice(0)) unmount();
    expect(document.activeElement).toBe(fallback);
    rect.mockRestore();
  });
});

describe("F-713 context menu look", () => {
  it("F-713 UX-26 QA-12: icons, separators between groups, kbd, is-danger Delete; menuitemradio checked", () => {
    const noop = () => {};
    mount(
      <ContextMenu
        items={[
          {
            id: "a",
            label: "Alpha",
            icon: "edit",
            group: "one",
            shortcut: "Enter",
            run: noop,
          },
          { id: "b", label: "Beta", icon: "code", group: "one", run: noop },
          {
            id: "c",
            label: "Gamma",
            icon: "trash",
            group: "two",
            danger: true,
            shortcut: "Delete",
            run: noop,
          },
          {
            id: "d",
            label: "Light",
            group: "three",
            checked: false,
            run: noop,
          },
          { id: "e", label: "Dark", group: "three", checked: true, run: noop },
        ]}
        at={{ x: 0, y: 0 }}
        onClose={() => {}}
      />,
    );
    const rows = [
      ...document.querySelectorAll<HTMLElement>('[role^="menuitem"]'),
    ];
    expect(rows.map((r) => r.getAttribute("role"))).toEqual([
      "menuitem",
      "menuitem",
      "menuitem",
      "menuitemradio",
      "menuitemradio",
    ]);
    expect(rows.map((r) => r.querySelector("svg") !== null)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(rows[0]?.querySelector("kbd")?.textContent).toBe("Enter");
    expect(rows[2]?.classList.contains("is-danger")).toBe(true);
    expect(rows[3]?.getAttribute("aria-checked")).toBe("false");
    expect(rows[4]?.getAttribute("aria-checked")).toBe("true");
    // a separator wherever the group changes, and only there
    const children = [...(menu().children as HTMLCollection)];
    expect(
      children.map((c) => c.getAttribute("role") ?? c.tagName.toLowerCase()),
    ).toEqual([
      "menuitem",
      "menuitem",
      "hr",
      "menuitem",
      "hr",
      "menuitemradio",
      "menuitemradio",
    ]);
    // the arrow keys skip the separators
    key(menu(), "ArrowDown");
    key(menu(), "ArrowDown");
    expect(document.activeElement).toBe(rows[2]);
  });
});
