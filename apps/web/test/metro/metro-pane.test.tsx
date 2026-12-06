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
        marked
        foreign={false}
        outOfDate={false}
        readOnly={false}
        onRegenerate={() => {}}
        onDownload={() => {}}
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

const button = (name: string) =>
  host.querySelector(
    `button[aria-label="${name}"]`,
  ) as HTMLButtonElement | null;
const text = (el: Element | null) => el?.textContent?.trim();
const named = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => text(b) === label);

describe("F-716 metro pane chrome", () => {
  it("F-716 step 4 FI-52 FI-55: the banner with Regenerate… shows only when out of date and not read-only; the toolbar has Zoom out, Zoom in and Download SVG; zoom disables at the ends; busy shows the spinner and 'Drawing the metro map…', never the .mmd text", () => {
    const regenerate = vi.fn();
    const download = vi.fn();
    show({ svgUrl: "blob:t", onRegenerate: regenerate, onDownload: download });
    expect(host.querySelector(".notice")).toBeNull();
    expect(named("Regenerate…")).toBeUndefined();
    show({ svgUrl: "blob:t", outOfDate: true, onRegenerate: regenerate });
    expect(host.querySelector(".notice")?.textContent).toContain(
      "The entry workflow changed since this map was drawn.",
    );
    act(() => named("Regenerate…")?.click());
    expect(regenerate).toHaveBeenCalledTimes(1);
    show({ svgUrl: "blob:t", outOfDate: true, readOnly: true });
    expect(host.querySelector(".notice")).not.toBeNull();
    expect(named("Regenerate…")).toBeUndefined();

    show({ svgUrl: "blob:t", onDownload: download });
    expect(button("Zoom out")).not.toBeNull();
    expect(button("Zoom in")).not.toBeNull();
    act(() => button("Download SVG")?.click());
    expect(download).toHaveBeenCalledTimes(1);
    const zoom = () => host.querySelector(".metro-zoom") as HTMLElement;
    expect(zoom().style.width).toBe("100%");
    act(() => button("Zoom in")?.click());
    expect(zoom().style.width).toBe("150%");
    for (let i = 0; i < 5; i += 1) act(() => button("Zoom in")?.click());
    expect(zoom().style.width).toBe("300%");
    expect(button("Zoom in")?.disabled).toBe(true);
    for (let i = 0; i < 9; i += 1) act(() => button("Zoom out")?.click());
    expect(zoom().style.width).toBe("50%");
    expect(button("Zoom out")?.disabled).toBe(true);
    // busy: no toolbar, no image
    show({ svgUrl: "blob:t", status: "rendering" });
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
