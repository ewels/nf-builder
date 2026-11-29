// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ToastRegion } from "../src/ui/toast";
import { clearToasts, toast, toastStore } from "../src/ui/toast-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<ToastRegion />));
  mounted.push(() => act(() => root.unmount()));
  return { host };
}

afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  act(() => clearToasts());
  document.body.replaceChildren();
});

describe("F-319 toast region", () => {
  it("F-319 QA-10: one polite role=status region holds every toast, errors included (UX-05)", () => {
    const { host } = mount();
    act(() => {
      toast({ text: "One" });
      toast({ text: "Two", tone: "success" });
      toast({ text: "Bad", tone: "error" });
    });
    const regions = host.querySelectorAll('[role="status"]');
    expect(regions).toHaveLength(1);
    expect(regions[0]?.getAttribute("aria-live")).toBe("polite");
    expect(regions[0]?.textContent).toContain("One");
    expect(regions[0]?.textContent).toContain("Two");
    expect(regions[0]?.textContent).toContain("Bad");
    expect(host.querySelector('[aria-live="assertive"]')).toBeNull();
  });

  it("F-319 QA-11: a dismiss button removes the toast, and Escape on a focused toast does too", () => {
    const { host } = mount();
    act(() => {
      toast({ text: "One", key: "a" });
      toast({ text: "Two", key: "b" });
    });
    const dismiss = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]',
    );
    act(() => dismiss?.click());
    expect(toastStore.getState().toasts.map((t) => t.text)).toEqual(["Two"]);
    const item = host.querySelector<HTMLElement>("[data-toast]");
    act(() => {
      item?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(toastStore.getState().toasts).toHaveLength(0);
  });

  it("F-319 QA-11: Escape on a toast is handled, so a dialog around it doesn't close", () => {
    const { host } = mount();
    act(() => {
      toast({ text: "One" });
    });
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      host.querySelector("[data-toast]")?.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("F-319 UX-15: the action button runs its action", () => {
    const { host } = mount();
    let ran = 0;
    act(() => {
      toast({
        text: "Added",
        action: { label: "Open configuration", run: () => ran++ },
      });
    });
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Open configuration",
    );
    act(() => button?.click());
    expect(ran).toBe(1);
  });

  it("F-319 QA-10: a toast never takes focus", () => {
    const { host } = mount();
    const before = document.activeElement;
    act(() => {
      toast({ text: "One" });
    });
    expect(document.activeElement).toBe(before);
    expect(host.contains(document.activeElement)).toBe(false);
  });

  it("F-319 QA-12: the region follows an open modal dialog, so a toast shows above it", async () => {
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    const { host } = mount();
    await act(async () => {
      dialog.setAttribute("open", "");
      await Promise.resolve();
    });
    await act(async () => {
      toast({ text: "Over the dialog" });
    });
    expect(dialog.textContent).toContain("Over the dialog");
    expect(host.textContent).not.toContain("Over the dialog");
  });
});
