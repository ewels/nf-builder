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
