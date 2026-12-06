// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { EmptyWorkflow } from "../src/canvas/empty-workflow";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: Parameters<ReturnType<typeof createRoot>["render"]>[0]) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createRoot(host).render(node));
  return host;
}

describe("F-714 empty workflow", () => {
  it("F-714 step 4 UX-21 UX-70: the empty workflow state has the plus tile, the title, the hint and Search components, which calls onSearch; read-only has no action", () => {
    const onSearch = vi.fn();
    const host = render(<EmptyWorkflow readOnly={false} onSearch={onSearch} />);
    expect(host.querySelector(".canvas-empty .state-tile svg")).not.toBeNull();
    expect(host.querySelector(".state-title")?.textContent).toBe(
      "This workflow is empty",
    );
    expect(host.querySelector(".state-text")?.textContent).toBe(
      "Drag a process from the palette, or press / to search components and modules.",
    );
    const button = host.querySelector("button");
    expect(button?.textContent).toBe("Search components");
    expect(button?.className).toContain("btn-secondary");
    expect(button?.className).toContain("btn-sm");
    act(() => button?.click());
    expect(onSearch).toHaveBeenCalledTimes(1);

    const readOnly = render(<EmptyWorkflow readOnly onSearch={onSearch} />);
    expect(readOnly.querySelector(".state-title")?.textContent).toBe(
      "This workflow is empty",
    );
    expect(readOnly.querySelector("button")).toBeNull();
    expect(readOnly.querySelector(".state-text")).toBeNull();
  });
});
