// @vitest-environment jsdom
import { act, type JSX } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { EmptyState, ErrorState, LoadingState } from "../src/ui/state";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: JSX.Element): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createRoot(host).render(node));
  return host;
}

describe("F-709 state views", () => {
  it("F-709 step 1 QA-10: EmptyState, LoadingState and ErrorState have a heading or text, one action and the right role", () => {
    const empty = render(
      <EmptyState
        icon="file"
        title="Nothing selected"
        action={<button type="button">Do it</button>}
      >
        Select a node.
      </EmptyState>,
    );
    expect(empty.querySelector("h3")?.textContent).toBe("Nothing selected");
    expect(empty.textContent).toContain("Select a node.");
    expect(empty.querySelectorAll("button").length).toBeLessThanOrEqual(1);
    expect(empty.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    const loading = render(<LoadingState>Loading templates…</LoadingState>);
    const status = loading.querySelector('[role="status"]');
    expect(status?.textContent).toContain("Loading templates…");
    expect(loading.querySelector(".spinner")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    const error = render(
      <ErrorState action={<button type="button">Retry</button>}>
        Templates couldn't be loaded.
      </ErrorState>,
    );
    expect(error.querySelector('[role="alert"]')?.textContent).toContain(
      "Templates couldn't be loaded.",
    );
  });
});
