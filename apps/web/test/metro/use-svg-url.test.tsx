// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useSvgUrl } from "../../src/metro/use-svg-url";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Image({ svg }: { readonly svg: string }) {
  return <img alt="" src={useSvgUrl(svg) ?? undefined} />;
}

it("F-607 FI-55: the SVG text is shown through a blob: URL, revoked on unmount", () => {
  const revoked: string[] = [];
  URL.createObjectURL = vi.fn(() => "blob:test/0");
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<Image svg="<svg/>" />));
  expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test/0");
  act(() => root.unmount());
  expect(revoked).toEqual(["blob:test/0"]);
});
