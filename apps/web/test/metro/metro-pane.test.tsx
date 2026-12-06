// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MetroPaneView } from "../../src/metro/metro-pane";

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

const show = (over: Partial<Parameters<typeof MetroPaneView>[0]> = {}) =>
  act(() =>
    root.render(
      <MetroPaneView
        svgUrl={null}
        status="idle"
        message={null}
        stations={1}
        marked
        foreign={false}
        {...over}
      />,
    ),
  );

describe("F-716 metro pane states", () => {
  it("F-716 step 4 FI-54 FI-55: the pane shows the map as an image; busy shows the spinner and 'Drawing the metro map…', never the .mmd text", () => {
    show({ svgUrl: "blob:test/1" });
    const img = host.querySelector("img.metro-map-image") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("blob:test/1");
    expect(host.querySelector("pre")).toBeNull();
    show({ svgUrl: "blob:test/1", status: "rendering" });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      "Drawing the metro map…",
    );
    expect(host.textContent).not.toContain("about 17 MB");
    show({ status: "loading", svgUrl: null });
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      "Drawing the metro map…",
    );
    expect(host.querySelector(".spinner")).not.toBeNull();
    expect(host.querySelector("pre")).toBeNull();
    expect(
      host
        .querySelector("[data-metro-status]")
        ?.getAttribute("data-metro-status"),
    ).toBe("loading");
  });

  it("F-716 step 4 FI-55: with no SVG the pane says why: no station, or a map the builder didn't make", () => {
    show({ stations: 0 });
    expect(host.textContent).toContain(
      "Add a process to the entry workflow to draw the metro map.",
    );
    show({ marked: false });
    expect(host.textContent).toContain(
      "This map wasn't made by nf-builder, so it isn't drawn here.",
    );
    show({ status: "error", message: "boom" });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("boom");
  });

  it("F-716 step 4 FI-55: an SVG the builder didn't make says it isn't replaced", () => {
    show({ svgUrl: "blob:x", foreign: true });
    expect(host.textContent).toContain("wasn't made by nf-builder");
  });
});
