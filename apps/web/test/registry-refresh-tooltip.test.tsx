// @vitest-environment jsdom
import type { RegistryIndex } from "@nf-builder/sources";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { RegistrySectionView } from "../src/registry/registry-section";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const index = (over: Partial<RegistryIndex>): RegistryIndex =>
  ({
    source: "snapshot",
    asOf: "2026-11-22T00:00:00.000Z",
    snapshotAt: "2026-11-22T00:00:00.000Z",
    modules: [],
    plugins: [],
    liveFailure: null,
    ...over,
  }) as unknown as RegistryIndex;

/** Focuses the Refresh button and returns the tooltip it shows. */
function tooltipFor(over: Partial<RegistryIndex>): string | null | undefined {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RegistrySectionView
        state={{
          status: "ready",
          index: index(over),
          refreshing: false,
          refreshFailure: null,
        }}
        now={new Date("2026-11-22T05:00:00Z")}
        query=""
        matches={null}
        onRefresh={() => undefined}
      />,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  const button = host.querySelector(
    'button[aria-label="Refresh registry data"]',
  ) as HTMLButtonElement;
  expect(button.hasAttribute("title")).toBe(false);
  act(() => button.focus());
  return host.querySelector('[role="tooltip"]')?.textContent;
}

describe("F-502 registry refresh tooltip (UX-14, ADR-0009)", () => {
  it("F-502 UX-14: a snapshot index's refresh tooltip gives the age and the build time", () => {
    expect(tooltipFor({})).toBe(
      "Snapshot · updated 5 hours ago; built 22 Nov 2026, 00:00 UTC",
    );
  });

  it("F-502 UX-14 ADR-0009: a live index's refresh tooltip gives both the live read time and the snapshot build time", () => {
    expect(
      tooltipFor({
        source: "live",
        asOf: "2026-11-22T05:00:00.000Z",
        snapshotAt: "2026-11-21T00:00:00.000Z",
      }),
    ).toBe(
      "Live · updated just now; read 22 Nov 2026, 05:00 UTC; snapshot built 21 Nov 2026, 00:00 UTC",
    );
  });

  it("F-502 F-707 UX-14 QA-10: the tooltip adds its id to the Refresh button's own aria-describedby", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <RegistrySectionView
          state={{
            status: "ready",
            index: index({}),
            refreshing: false,
            refreshFailure: null,
          }}
          now={new Date("2026-11-22T05:00:00Z")}
          query=""
          matches={null}
          onRefresh={() => undefined}
        />,
      ),
    );
    mounted.push(() => act(() => root.unmount()));
    const button = host.querySelector(
      'button[aria-label="Refresh registry data"]',
    ) as HTMLButtonElement;
    act(() => button.focus());
    const tip = host.querySelector('[role="tooltip"]') as HTMLElement;
    const ids = (button.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toContain("registry-source");
    expect(ids).toContain(tip.id);
  });
});
