// @vitest-environment jsdom
import type { JSX } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore, tabFor } from "../src/canvas/canvas-store";
import { useClipboardKeys } from "../src/canvas/use-clipboard-keys";
import {
  registerCanvasCommands,
  registerViewport,
} from "../src/canvas/viewport";
import { leftViewStore, useLeftView } from "../src/shell/left-view";
import { pageStore } from "../src/shell/page-store";
import { usePageKeys } from "../src/shell/use-page-keys";
import { useViewModeKeys } from "../src/views/use-view-mode-keys";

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
  pageStore.getState().reset();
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

function AllKeys(): JSX.Element {
  useViewModeKeys();
  useClipboardKeys();
  usePageKeys();
  return <input aria-label="Search components" />;
}

describe("canvas keys off the Workflow page", () => {
  it("F-719 step 4 UX-70: F, L, /, G, S, C, Delete, copy and paste do nothing off Workflow", () => {
    const tab = tabFor({ path: "main.nf", name: null });
    const actions = {
      chooseMode: vi.fn(),
      deleteSelection: vi.fn(),
      copySelection: vi.fn(),
      paste: vi.fn(),
    };
    const commands = { fit: vi.fn(), layoutAll: vi.fn() };
    const before = canvasStore.getState();
    canvasStore.setState({
      ...actions,
      summary: {} as never,
      tabs: [tab],
      activeTab: tab.id,
      selection: ["node"],
    });
    const unregister = [
      registerCanvasCommands(tab.id, commands),
      registerViewport({ tab: tab.id, centre: () => ({ x: 0, y: 0 }) }),
    ];
    const calls = [...Object.values(actions), ...Object.values(commands)];
    const keys: KeyboardEventInit[] = [
      { key: "/" },
      { key: "f" },
      { key: "l" },
      { key: "g" },
      { key: "s" },
      { key: "c" },
      { key: "Delete" },
      { key: "c", ctrlKey: true },
      { key: "v", ctrlKey: true },
    ];
    const press = () =>
      keys.map((init) => {
        const event = new KeyboardEvent("keydown", {
          ...init,
          bubbles: true,
          cancelable: true,
        });
        act(() => {
          document.body.dispatchEvent(event);
        });
        return event.defaultPrevented;
      });
    act(() => root.render(<AllKeys />));
    act(() => pageStore.getState().open("settings"));

    expect(press()).toEqual(keys.map(() => false));
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);

    act(() => pageStore.getState().open("workflow"));
    // `/` last: once the search has the focus, the other keys are the field's
    keys.push(...keys.splice(0, 1));
    expect(press()).toEqual(keys.map(() => true));
    for (const call of calls) expect(call).toHaveBeenCalled();
    expect(document.activeElement).toBe(host.querySelector("input"));

    for (const off of unregister) off();
    canvasStore.setState(before, true);
  });
});
