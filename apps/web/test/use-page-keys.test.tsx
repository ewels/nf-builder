// @vitest-environment jsdom
import type { JSX } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { leftViewStore, useLeftView } from "../src/shell/left-view";
import { usePageKeys } from "../src/shell/use-page-keys";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The left column's two panels: the search lives in the Components one, which the Files view hides. */
function Harness(): JSX.Element {
  usePageKeys();
  const [view] = useLeftView();
  return (
    <div>
      <div hidden={view !== "components"}>
        <input aria-label="Search components" />
      </div>
      <div hidden={view !== "files"}>Files</div>
    </div>
  );
}

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  leftViewStore.getState().setView("components");
});

describe("page keys hook", () => {
  it("F-701 UX-70: / with the Files view showing switches to Components, then focuses the search", () => {
    act(() => root.render(<Harness />));
    act(() => leftViewStore.getState().setView("files"));
    const search = host.querySelector("input") as HTMLInputElement;
    expect((search.parentElement as HTMLElement).hidden).toBe(true);
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "/", bubbles: true }),
      );
    });
    expect(leftViewStore.getState().view).toBe("components");
    expect((search.parentElement as HTMLElement).hidden).toBe(false);
    expect(document.activeElement).toBe(search);
  });
});
