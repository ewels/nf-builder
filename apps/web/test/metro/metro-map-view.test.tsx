// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MetroMapView } from "../../src/metro/metro-map-view";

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

const MAP = "graph LR\n    a[A]\n";
const show = async (
  files: Record<string, string | null>,
  state: {
    foreignSvg?: boolean;
    status?: "idle" | "loading" | "rendering" | "error";
    message?: string | null;
  } = {},
) => {
  await act(async () =>
    root.render(
      <MetroMapView
        files={
          files["assets/metro_map.mmd"] === undefined
            ? null
            : {
                mmd: files["assets/metro_map.mmd"] ?? null,
                svg: files["docs/images/metro_map.svg"] ?? null,
              }
        }
        foreignSvg={state.foreignSvg ?? false}
        stations={files["assets/metro_map.mmd"] === MAP ? 1 : 0}
        status={state.status ?? "idle"}
        message={state.message ?? null}
      />,
    ),
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

describe("F-607 metro map view", () => {
  it("F-607 FI-55: shows an img with a blob: URL and revokes it on unmount", async () => {
    await show({
      "assets/metro_map.mmd": MAP,
      "docs/images/metro_map.svg": "<svg/>",
    });
    const img = host.querySelector("img");
    expect(img?.getAttribute("src")).toBe("blob:test/0");
    expect(img?.getAttribute("alt")).toBe("Metro map of the pipeline");
    await act(async () => root.unmount());
    expect(revoked).toEqual(["blob:test/0"]);
  });

  it("F-607 F-716 step 4 FI-55: idle with no SVG shows the .mmd text; loading or rendering shows the spinner and 'Drawing the metro map…' and no <pre>; an error shows the alert", async () => {
    await show({ "assets/metro_map.mmd": MAP });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("pre")?.textContent).toBe(MAP);
    for (const status of ["loading", "rendering"] as const) {
      await show({ "assets/metro_map.mmd": MAP }, { status });
      expect(host.querySelector("pre")).toBeNull();
      expect(host.querySelector(".spinner")).not.toBeNull();
      expect(host.querySelector("[role=status]")?.textContent).toContain(
        "Drawing the metro map…",
      );
    }
    await show({ "assets/metro_map.mmd": MAP }, { status: "loading" });
    expect(host.textContent).toContain("First run loads nf-metro (about");
    await show({ "assets/metro_map.mmd": MAP }, { status: "rendering" });
    expect(host.textContent).not.toContain("First run loads");
    await show(
      { "assets/metro_map.mmd": MAP },
      { status: "error", message: "boom" },
    );
    expect(host.querySelector("[role=alert]")?.textContent).toContain("boom");
  });

  it("F-607 FI-55: with no stations it says to add a process; with no map it shows nothing", async () => {
    await show({ "assets/metro_map.mmd": "graph LR\n" });
    expect(host.textContent).toContain(
      "Add a process to the entry workflow to draw the metro map.",
    );
    await show({});
    expect(host.textContent).toBe("");
  });

  it("F-607 FI-55: a foreign SVG is not replaced, and the pane says so", async () => {
    await show({ "assets/metro_map.mmd": MAP }, { foreignSvg: true });
    expect(host.textContent).toContain(
      "docs/images/metro_map.svg wasn't made by nf-builder, so it isn't replaced.",
    );
  });
});
