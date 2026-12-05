// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppHeader } from "../src/shell/app-header";
import { ThemeControl } from "../src/shell/theme-control";
import { themeStore } from "../src/theme/theme-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});

const mounted: (() => void)[] = [];

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  mounted.push(() => act(() => root.unmount()));
  return host;
}

afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  act(() => themeStore.getState().setChoice("system"));
  document.body.replaceChildren();
});

const radios = (host: HTMLElement) => [
  ...host.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
];

describe("F-706 theme control (ADR 0098)", () => {
  it("F-706 UX-01 QA-11: a radio group Theme offers Light, Dark and System, with System checked by default", () => {
    const host = mount(<ThemeControl />);
    const group = host.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute("aria-label")).toBe("Theme");
    expect(
      radios(host).map((r) => [
        r.textContent,
        r.getAttribute("aria-checked") === "true",
      ]),
    ).toEqual([
      ["Light", false],
      ["Dark", false],
      ["System", true],
    ]);
  });

  it("F-706 UX-01: choosing Light updates the store", () => {
    const host = mount(<ThemeControl />);
    const light = radios(host)[0] as HTMLButtonElement;
    act(() => light.click());
    expect(themeStore.getState().choice).toBe("light");
    expect(radios(host)[0]?.getAttribute("aria-checked")).toBe("true");
    expect(radios(host)[2]?.getAttribute("aria-checked")).toBe("false");
  });

  it("F-706 UX-04: the control is in the read-only header as well", () => {
    const host = mount(
      <AppHeader
        languageVersions={["26.10"]}
        projectControls={null}
        saveLabel="Saved"
        saveFailed={null}
        storageWarning={null}
        storageNote={false}
        onNewProject={() => undefined}
        onImport={() => undefined}
        onExport={() => undefined}
        canExport={false}
        readOnly
      />,
    );
    expect(host.querySelector('[aria-label="Theme"]')).not.toBeNull();
    expect(host.querySelector(".header-actions")).toBeNull();
  });
});
