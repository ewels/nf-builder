// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MetroPaneView } from "../../src/metro/metro-pane";
import { METRO_ZOOMS, zoomStep } from "../../src/metro/zoom";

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
        onOpenCode={() => {}}
        foreign={false}
        outOfDate={false}
        note={null}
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
    show({ svgUrl: null, status: "rendering" });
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

  it("F-716 step 4 FI-55: with no SVG the pane says why: no station", () => {
    show({ stations: 0 });
    expect(host.textContent).toContain(
      "Add a process to the entry workflow to draw the metro map.",
    );
  });

  it("F-724 step 4 FI-55: an error gives its reason without the traceback, and Open Code", () => {
    const onOpenCode = vi.fn();
    show({
      status: "error",
      message: 'Traceback:\n  File "x.py", line 1\nValueError: two\nlines',
      onOpenCode,
    });
    const alert = host.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("The metro map couldn't be drawn.");
    expect(alert.querySelector(".metro-error-reason")?.textContent).toBe(
      "two\nlines",
    );
    act(() => alert.querySelector("button")?.click());
    expect(alert.querySelector("button")?.textContent).toBe("Open Code");
    expect(onOpenCode).toHaveBeenCalled();
  });

  it("F-716 step 4 FI-55: an SVG the builder didn't make says it isn't replaced", () => {
    show({ svgUrl: "blob:x", foreign: true });
    expect(host.textContent).toContain(
      "docs/images/metro_map.svg wasn't made by nf-builder, so it isn't replaced.",
    );
  });

  it("F-607 F-716 step 4 FI-54: only the first run says the renderer is being loaded", () => {
    show({ status: "loading" });
    expect(host.textContent).toContain("First run loads nf-metro (about");
    show({ status: "rendering" });
    expect(host.textContent).not.toContain("First run loads");
  });
});

describe("F-723 metro pane redraw", () => {
  it("F-723 step 1 FI-54: the earlier drawing stays while it is redrawn, marked busy, with the zoom kept", () => {
    show({ svgUrl: "blob:t" });
    act(() => button("Zoom in")?.click());
    const image = host.querySelector("img.metro-map-image");
    show({ svgUrl: "blob:t", status: "rendering" });
    expect(host.querySelector("img.metro-map-image")).toBe(image);
    expect(host.querySelector(".metro-zoom-level")?.textContent).toBe("150%");
    expect(host.querySelector(".metro-stage")?.getAttribute("aria-busy")).toBe(
      "true",
    );
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      "Drawing the metro map…",
    );
    show({ svgUrl: "blob:t" });
    expect(host.querySelector('[role="status"]')?.textContent ?? "").toBe("");
    expect(host.querySelector(".metro-stage")?.hasAttribute("aria-busy")).toBe(
      false,
    );
  });

  it("F-723 FI-54: a cold renderer keeps the earlier drawing too", () => {
    show({ svgUrl: "blob:t" });
    const image = host.querySelector("img.metro-map-image");
    show({ svgUrl: "blob:t", status: "loading" });
    expect(host.querySelector("img.metro-map-image")).toBe(image);
    expect(host.querySelector(".metro-stage")?.getAttribute("aria-busy")).toBe(
      "true",
    );
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      "Drawing the metro map…",
    );
  });
});

const button = (name: string) =>
  host.querySelector(
    `button[aria-label="${name}"]`,
  ) as HTMLButtonElement | null;

describe("F-716 metro pane chrome", () => {
  it("F-716 step 4 FI-52 FI-55: the out-of-date banner has no button of its own; the zoom card has Zoom out, the percentage, Zoom in and Fit map; zoom disables at the ends; busy has no card and never the .mmd text", () => {
    show({ svgUrl: "blob:t" });
    expect(host.querySelector(".notice")).toBeNull();
    show({ svgUrl: "blob:t", outOfDate: true });
    expect(host.querySelector(".notice")?.textContent).toContain(
      "The entry workflow changed since this map was drawn.",
    );
    expect(host.querySelector(".notice button")).toBeNull();

    const zoom = () => host.querySelector(".metro-zoom") as HTMLElement;
    const level = () => host.querySelector(".metro-zoom-level")?.textContent;
    expect(zoom().style.width).toBe("100%");
    expect(level()).toBe("100%");
    act(() => button("Zoom in")?.click());
    expect(zoom().style.width).toBe("150%");
    expect(level()).toBe("150%");
    for (let i = 0; i < 5; i += 1) act(() => button("Zoom in")?.click());
    expect(zoom().style.width).toBe("300%");
    expect(button("Zoom in")?.disabled).toBe(true);
    for (let i = 0; i < 9; i += 1) act(() => button("Zoom out")?.click());
    expect(zoom().style.width).toBe("50%");
    expect(button("Zoom out")?.disabled).toBe(true);
    act(() => button("Fit map")?.click());
    expect(zoom().style.width).toBe("100%");
    // busy with no earlier drawing: no card, no image
    show({ svgUrl: null, status: "rendering" });
    expect(button("Zoom in")).toBeNull();
    expect(host.querySelector("pre")).toBeNull();
  });

  it("F-716 step 4: zoomStep moves one step and clamps at the ends", () => {
    expect(zoomStep(1, 1)).toBe(1.5);
    expect(zoomStep(1, -1)).toBe(0.75);
    expect(zoomStep(0.5, -1)).toBe(0.5);
    expect(zoomStep(3, 1)).toBe(3);
    expect(zoomStep(1.2, 1)).toBe(1.5);
    expect(zoomStep(1.2, -1)).toBe(1);
    expect(METRO_ZOOMS).toEqual([0.5, 0.75, 1, 1.5, 2, 3]);
  });
});
