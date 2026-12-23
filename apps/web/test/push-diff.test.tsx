// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { PushDiff, PushDiffLoader } from "../src/github/push-diff";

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
    await show(<PushDiff path="a.nf" original="" modified="new" />);
    const added = host.querySelector("[data-testid=stub]");
    expect(added?.getAttribute("data-original")).toBe("");
    expect(added?.getAttribute("data-modified")).toBe("new");
    await show(<PushDiff path="a.nf" original="old" modified="" />);
    const gone = host.querySelector("[data-testid=stub]");
    expect(gone?.getAttribute("data-original")).toBe("old");
    expect(gone?.getAttribute("data-modified")).toBe("");
  });

  it("F-411 step 2 UX-63: a binary file shows the no-diff note", async () => {
    await show(<PushDiff path="a.bin" original={null} modified="x" />);
    expect(host.textContent).toContain("Binary file");
    expect(host.querySelector("[data-testid=stub]")).toBeNull();
  });

  it("F-411 UX-63: PushDiffLoader keeps the shown diff while new sources for the same path load, and shows Loading only for a new path", async () => {
    const gate: { release: () => void } = { release: () => undefined };
    const sourcesOf = (current: string, wait?: Promise<void>) => ({
      baseline: async () => "base",
      current: async () => {
        await wait;
        return current;
      },
    });
    await show(
      <PushDiffLoader
        path="a.nf"
        change="modified"
        sources={sourcesOf("v1")}
      />,
    );
    expect(
      host.querySelector("[data-testid=stub]")?.getAttribute("data-modified"),
    ).toBe("v1");
    const wait = new Promise<void>((r) => {
      gate.release = r;
    });
    await show(
      <PushDiffLoader
        path="a.nf"
        change="modified"
        sources={sourcesOf("v2", wait)}
      />,
    );
    // new sources, same path: v1 stays on screen
    expect(host.textContent).not.toContain("Loading the diff");
    expect(
      host.querySelector("[data-testid=stub]")?.getAttribute("data-modified"),
    ).toBe("v1");
    await act(async () => gate.release());
    await show(
      <PushDiffLoader
        path="a.nf"
        change="modified"
        sources={sourcesOf("v2", wait)}
      />,
    );
    expect(
      host.querySelector("[data-testid=stub]")?.getAttribute("data-modified"),
    ).toBe("v2");
    // a new path shows Loading
    const wait2 = new Promise<void>(() => undefined);
    await show(
      <PushDiffLoader
        path="b.nf"
        change="modified"
        sources={sourcesOf("x", wait2)}
      />,
    );
    expect(host.textContent).toContain("Loading the diff");
  });

  it("F-722 step 2 UX-63: an edit, undo or redo of the shown path reloads the current side in place", async () => {
    let text = "second";
    const sources = {
      baseline: async () => "base",
      current: vi.fn(async () => text),
    };
    await show(
      <PushDiffLoader path="a.nf" change="modified" sources={sources} />,
    );
    const stub = host.querySelector("[data-testid=stub]");
    expect(stub?.getAttribute("data-modified")).toBe("second");
    const change = async (revision: number, path: string) => {
      await act(async () => {
        canvasStore.setState({ lastChange: { revision, paths: [path] } });
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
    };
    await change(7, "other.nf");
    expect(sources.current).toHaveBeenCalledTimes(1);
    text = "first";
    await change(8, "a.nf");
    expect(host.querySelector("[data-testid=stub]")).toBe(stub);
    expect(stub?.getAttribute("data-modified")).toBe("first");
    expect(host.textContent).not.toContain("Loading the diff");
    canvasStore.setState({ lastChange: null });
  });
});
