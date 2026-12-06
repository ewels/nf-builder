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

const button = (host: HTMLElement) =>
  host.querySelector('button[aria-label="Theme"]') as HTMLButtonElement;
const choices = () => [
  ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
];

describe("F-706 theme control (ADR 0098, ADR 0103)", () => {
  it("F-706 UX-01 QA-11 F-713: an icon button Theme opens a menu of Light, Dark and System, with System checked by default", () => {
    const host = mount(<ThemeControl />);
    const trigger = button(host);
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.querySelector("svg")).not.toBeNull();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    act(() => trigger.click());
    expect(
      choices().map((r) => [
        r.textContent,
        r.getAttribute("aria-checked") === "true",
      ]),
    ).toEqual([
      ["Light", false],
      ["Dark", false],
      ["System", true],
    ]);
  });

  it("F-706 UX-01: choosing Dark updates the store and closes the menu", () => {
    const host = mount(<ThemeControl />);
    act(() => button(host).click());
    act(() => (choices()[1] as HTMLElement).click());
    expect(themeStore.getState().choice).toBe("dark");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    act(() => button(host).click());
    expect(choices().map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it("F-706 UX-04: the control is in the read-only header as well", () => {
    const host = mount(
      <AppHeader
        languageVersions={["26.10"]}
        projectControls={null}
        history={null}
        saveLabel="Saved in this browser"
        saved
        saveFailed={null}
        onNewProject={() => undefined}
        onImport={() => undefined}
        onExport={() => undefined}
        onExportNow={() => undefined}
        canExport={false}
        readOnly
      />,
    );
    expect(host.querySelector('[aria-label="Theme"]')).not.toBeNull();
    expect(host.querySelector(".header-actions")).toBeNull();
  });
});
