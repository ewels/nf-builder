// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ColumnSeparator } from "../src/shell/column-separator";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  // jsdom has no pointer capture
  HTMLElement.prototype.setPointerCapture = () => undefined;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const dragStart = (): Event => {
  const draggable = document.createElement("button");
  draggable.draggable = true;
  document.body.append(draggable);
  const event = new Event("dragstart", { bubbles: true, cancelable: true });
  draggable.dispatchEvent(event);
  draggable.remove();
  return event;
};

describe("F-201 F-308 UX-02 column separator", () => {
  it("F-201 F-308 UX-02: while a separator is dragged, a native drag of any draggable element (a palette item) is cancelled, so the resize isn't interrupted; afterwards drags work", () => {
    act(() => root.render(<ColumnSeparator side="left" label="Resize" />));
    const sep = host.querySelector("hr") as HTMLElement;
    expect(dragStart().defaultPrevented).toBe(false);
    act(() => {
      sep.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: 10,
        }),
      );
    });
    expect(dragStart().defaultPrevented).toBe(true);
    act(() => {
      sep.dispatchEvent(
        new PointerEvent("lostpointercapture", { bubbles: true, pointerId: 1 }),
      );
    });
    expect(dragStart().defaultPrevented).toBe(false);
  });
});
