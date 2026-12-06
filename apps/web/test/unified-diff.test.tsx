// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { UnifiedDiff } from "../src/code/unified-diff";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

describe("F-712 unified diff", () => {
  it('F-712 step 4 QA-10: the path above, line numbers, a + and − column, diff-add and diff-del rows with hidden "added"/"removed" words, a named region', () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(() => act(() => root.unmount()));
    act(() =>
      root.render(
        <UnifiedDiff
          path="assets/metro_map.mmd"
          before={"a\nb\nc\n"}
          after={"a\nx\nc\n"}
          label="Map before and after"
        />,
      ),
    );
    expect(host.querySelector(".unified-diff-path")?.textContent).toBe(
      "assets/metro_map.mmd",
    );
    const region = host.querySelector(".unified-diff") as HTMLElement;
    expect(region.tagName).toBe("SECTION");
    expect(region.getAttribute("aria-label")).toBe("Map before and after");
    expect(region.classList.contains("code")).toBe(true);
    const rows = [...region.querySelectorAll(".unified-diff-row")];
    expect(rows.map((r) => r.querySelector(".ln")?.textContent)).toEqual([
      "1",
      "2",
      "2",
      "3",
    ]);
    expect(rows.map((r) => r.querySelector(".sign")?.textContent)).toEqual([
      "",
      "−",
      "+",
      "",
    ]);
    expect(rows[1]?.classList.contains("diff-del")).toBe(true);
    expect(rows[2]?.classList.contains("diff-add")).toBe(true);
    expect(rows[1]?.querySelector(".visually-hidden")?.textContent).toContain(
      "removed",
    );
    expect(rows[2]?.querySelector(".visually-hidden")?.textContent).toContain(
      "added",
    );
    expect(rows[0]?.querySelector(".visually-hidden")).toBeNull();
    expect(rows[1]?.querySelector(".text")?.textContent).toBe("b");
  });
});

describe("F-716 unified diff scroll", () => {
  it("F-716 ADR-0107 FI-21: the region scrolls to the first changed row", () => {
    const tops = new WeakMap<Element, number>();
    const scrolls = new WeakMap<Element, number>();
    const offsetTop = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetTop",
    );
    const scrollTop = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "scrollTop",
    );
    // a row is 20 px high, in order
    Object.defineProperty(HTMLElement.prototype, "offsetTop", {
      configurable: true,
      get(this: HTMLElement) {
        return (
          tops.get(this) ??
          [...(this.parentElement?.children ?? [])].indexOf(this) * 20
        );
      },
    });
    Object.defineProperty(Element.prototype, "scrollTop", {
      configurable: true,
      get(this: Element) {
        return scrolls.get(this) ?? 0;
      },
      set(this: Element, value: number) {
        scrolls.set(this, value);
      },
    });
    try {
      const top = (before: string, after: string): number => {
        const host = document.createElement("div");
        document.body.append(host);
        const root = createRoot(host);
        mounted.push(() => act(() => root.unmount()));
        act(() =>
          root.render(
            <UnifiedDiff path="f" before={before} after={after} label="d" />,
          ),
        );
        return (host.querySelector(".unified-diff") as HTMLElement).scrollTop;
      };
      const lines = (n: number) =>
        Array.from({ length: n }, (_, i) => `line ${i}\n`).join("");
      // the first change is the row at index 10: 200 px down, so the region is scrolled to 200 - 60
      expect(
        top(
          lines(30),
          lines(10) + "changed\n" + lines(30).slice(lines(10).length),
        ),
      ).toBe(140);
      // an early change (the row at index 1) stays at the top
      expect(top(lines(30), "line 0\nchanged\n" + lines(30).slice(14))).toBe(0);
      // no change: nothing to scroll to
      expect(top(lines(5), lines(5))).toBe(0);
    } finally {
      if (offsetTop)
        Object.defineProperty(HTMLElement.prototype, "offsetTop", offsetTop);
      else Reflect.deleteProperty(HTMLElement.prototype, "offsetTop");
      if (scrollTop)
        Object.defineProperty(Element.prototype, "scrollTop", scrollTop);
    }
  });
});
