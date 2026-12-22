// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { leftViewStore, openFilesView } from "../src/shell/left-view";
import { pageStore } from "../src/shell/page-store";

describe("F-713 UX-20 open files view", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    leftViewStore.getState().setView("components");
    pageStore.getState().reset();
  });

  it("F-719 ADR-0131: opening the Files view from another page shows Workflow", () => {
    pageStore.getState().open("settings");
    openFilesView();
    expect(pageStore.getState().page).toBe("workflow");
  });

  it("F-713 UX-20 ADR-0103: the Open file action shows the Files view and focuses the tree's tab stop once its rows exist", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame"] });
    document.body.innerHTML =
      '<div id="left-panel-files"><ul role="tree"></ul></div>';
    openFilesView();
    expect(leftViewStore.getState().view).toBe("files");
    // no rows yet: nothing to focus, and it tries again on the next frame
    vi.advanceTimersByTime(40);
    expect(document.activeElement).toBe(document.body);
    document
      .querySelector("ul")
      ?.insertAdjacentHTML(
        "beforeend",
        '<li role="treeitem" tabindex="-1">a</li><li role="treeitem" tabindex="0">b</li>',
      );
    vi.advanceTimersByTime(40);
    expect(document.activeElement?.textContent).toBe("b");
  });
});
