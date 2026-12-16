// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PushDiff } from "../src/github/push-diff";

vi.mock("../src/code/text-diff", () => ({
  default: (p: { original: string; modified: string }) => (
    <div
      data-testid="stub"
      data-original={p.original}
      data-modified={p.modified}
    />
  ),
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
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = async (el: React.ReactElement) => {
  await act(async () => {
    root.render(el);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

describe("PushDiff", () => {
  it("F-411 step 2 UX-63: an added file diffs against an empty original, a deleted one against an empty modified", async () => {
    await show(
      <PushDiff
        path="a.nf"
        change="added"
        original=""
        modified="new"
        problem={null}
      />,
    );
    const added = host.querySelector("[data-testid=stub]");
    expect(added?.getAttribute("data-original")).toBe("");
    expect(added?.getAttribute("data-modified")).toBe("new");
    await show(
      <PushDiff
        path="a.nf"
        change="deleted"
        original="old"
        modified=""
        problem={null}
      />,
    );
    const gone = host.querySelector("[data-testid=stub]");
    expect(gone?.getAttribute("data-original")).toBe("old");
    expect(gone?.getAttribute("data-modified")).toBe("");
  });

  it("F-411 step 2 UX-63: a binary file shows the no-diff note", async () => {
    await show(
      <PushDiff
        path="a.bin"
        change="modified"
        original={null}
        modified="x"
        problem={null}
      />,
    );
    expect(host.textContent).toContain("Binary file");
    expect(host.querySelector("[data-testid=stub]")).toBeNull();
  });
});
