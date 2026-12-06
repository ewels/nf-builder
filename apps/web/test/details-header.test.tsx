// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DetailsHeaderView } from "../src/details/details-header";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function mount(readOnly: boolean, calls: string[]) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <DetailsHeaderView
        selected
        readOnly={readOnly}
        edit={{ reason: null, onOpen: () => calls.push("edit") }}
        more={{
          onCopy: () => calls.push("copy"),
          onDelete: readOnly ? undefined : () => calls.push("delete"),
        }}
      />,
    ),
  );
  return host;
}
afterEach(() => {
  document.body.innerHTML = "";
});

const more = () =>
  document.querySelector<HTMLButtonElement>('[data-action="more"]');
const items = () =>
  [...document.querySelectorAll('[role="menuitem"]')].map((i) =>
    i.textContent?.replace(/Ctrl.*|⌘.*/, ""),
  );

describe("F-310 UX-26 UX-32 ADR-0106 details header More menu", () => {
  it("F-713 UX-26: More opens a menu with Copy, then Delete apart in the danger colour; choosing Delete runs it", () => {
    const calls: string[] = [];
    mount(false, calls);
    act(() => more()?.click());
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(items()).toEqual(["Copy", "Delete"]);
    expect(document.querySelectorAll("hr")).toHaveLength(1);
    expect(
      document
        .querySelectorAll('[role="menuitem"]')[1]
        ?.classList.contains("is-danger"),
    ).toBe(true);
    act(() =>
      (
        document.querySelectorAll('[role="menuitem"]')[1] as HTMLElement
      ).click(),
    );
    expect(calls).toEqual(["delete"]);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("F-713 UX-26: ArrowDown opens the menu, Escape closes it and focus returns to More; a menu with Copy only has one item", () => {
    const calls: string[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    act(() =>
      createRoot(host).render(
        <DetailsHeaderView
          selected
          more={{ onCopy: () => calls.push("copy") }}
        />,
      ),
    );
    const button = more();
    act(() => {
      button?.focus();
      button?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
    });
    expect(items()).toEqual(["Copy"]);
    act(() => {
      document
        .querySelector('[role="menu"]')
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
    });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("F-316 UX-32: the Edit icon button's tooltip names what it edits", () => {
    mount(false, []);
    const edit = document.querySelector<HTMLElement>('[data-action="edit"]');
    act(() => edit?.focus());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
      "Edit this process",
    );
  });
});
