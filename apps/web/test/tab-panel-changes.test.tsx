// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore, changesTabFor } from "../src/canvas/canvas-store";
import { readOnlyStore } from "../src/read-only/read-only-store";
import { READ_ONLY_CHANGES_NOTE, TabPanel } from "../src/views/tab-panel";

vi.mock("../src/github/changes-pane", () => ({
  default: () => <div data-testid="changes-pane" />,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const tab = changesTabFor();
  canvasStore.setState({
    summary: { revision: 1, workflows: [], files: [] } as never,
    tabs: [tab],
    activeTab: tab.id,
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  readOnlyStore.setState({ readOnly: false });
  canvasStore.setState({ summary: null, tabs: [], activeTab: null });
});

describe("F-411 tab panel", () => {
  it("F-411 UX-04: read-only, the Changes tab shows a note instead of the changes; otherwise the changes pane, with no code pane", async () => {
    readOnlyStore.setState({ readOnly: true });
    await act(async () => root.render(<TabPanel />));
    expect(host.querySelector(".read-only-file-note")?.textContent).toBe(
      READ_ONLY_CHANGES_NOTE,
    );
    expect(host.querySelector('[data-testid="changes-pane"]')).toBeNull();
    readOnlyStore.setState({ readOnly: false });
    await act(async () => root.render(<TabPanel />));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(host.querySelector('[data-testid="changes-pane"]')).not.toBeNull();
    expect(host.querySelector(".read-only-file-note")).toBeNull();
    expect(host.querySelector(".code-pane")).toBeNull();
    expect(host.querySelector(".panel-bar")).toBeNull();
  });
});
