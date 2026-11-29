// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { FilesPanelView } from "../src/files/files-panel";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("F-318 files configuration button", () => {
  it("F-318 UX-16 FI-01: the Configuration button opens the config tab", async () => {
    const open = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <FilesPanelView
          status="ready"
          message={null}
          projectName="Demo"
          rows={[]}
          selected={null}
          onSelect={() => undefined}
          onActivate={() => undefined}
          onOpenConfig={open}
        />,
      ),
    );
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Configuration",
    ) as HTMLButtonElement;
    await act(async () => button.click());
    expect(open).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    host.remove();
  });
});
