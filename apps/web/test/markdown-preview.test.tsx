// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import MarkdownPreview from "../src/markdown/markdown-preview";

const files: Record<string, string> = {
  "README.md": "# P\n\n![Map](docs/images/metro_map.svg)\n",
  "docs/images/metro_map.svg": "<svg/>",
};
vi.mock("../src/engine/engine-client", () => ({
  getEngine: () => ({ readFile: async (p: string) => files[p] ?? null }),
  onEngineChange: () => () => undefined,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const created: string[] = [];
const revoked: string[] = [];
beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:test/${created.length}`;
    created.push(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => host.remove());

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });

describe("F-607 FI-30 markdown preview project images", () => {
  it("F-607 FI-30: a project .svg shows through a blob: URL that is revoked on re-render and on unmount", async () => {
    await act(async () =>
      root.render(<MarkdownPreview path="README.md" onStatus={() => {}} />),
    );
    await settle();
    expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test/0");
    expect(revoked).toEqual([]);
    // the file changes: the preview is drawn again and the old URL goes
    await act(async () =>
      canvasStore.setState({
        lastChange: { revision: 5, paths: ["README.md"] },
      } as never),
    );
    await settle();
    expect(revoked).toEqual(["blob:test/0"]);
    expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test/1");
    await act(async () => root.unmount());
    expect(revoked).toEqual(["blob:test/0", "blob:test/1"]);
  });
});
