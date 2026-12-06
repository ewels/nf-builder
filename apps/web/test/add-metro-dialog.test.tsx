// @vitest-environment jsdom
import type { MetroPreview } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddMetroDialog } from "../src/metro/add-metro-dialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const plan = (over: Partial<MetroPreview> = {}): MetroPreview => ({
  revision: 1,
  current: null,
  generated: "map\n",
  stations: 3,
  title: "rnaseq",
  handEdited: false,
  ...over,
});

async function show(over: Partial<MetroPreview> = {}) {
  const props = {
    projectName: "My project",
    preview: async () => plan(over),
    onAdd: vi.fn(async () => undefined),
    onClose: vi.fn(),
  };
  await act(async () => root.render(<AddMetroDialog {...props} />));
  await flush();
  return props;
}
const title = () =>
  host.querySelector('input[type="text"]') as HTMLInputElement;
const readme = () =>
  host.querySelector('input[type="checkbox"]') as HTMLInputElement;

describe("F-712 add metro dialog", () => {
  it('F-712 step 5 FI-50: description, a Title prefilled from manifest.name, "Show it in the README" on, primary "Add metro map"; onAdd gets title and readme', async () => {
    const props = await show();
    expect(host.textContent).toContain(
      "Draws the entry workflow as a metro map with nf-metro and saves it as assets/metro_map.mmd.",
    );
    expect(title().value).toBe("rnaseq");
    expect(host.textContent).toContain("Show it in the README");
    expect(readme().checked).toBe(true);
    expect(button("Add metro map")?.hasAttribute("disabled")).toBe(false);
    await act(async () => button("Add metro map")?.click());
    await flush();
    expect(props.onAdd).toHaveBeenCalledWith({
      title: "rnaseq",
      readme: true,
    });
  });

  it("F-712 step 5 FI-50: an edited Title and the README switched off reach onAdd", async () => {
    const typed = await show();
    await act(async () => {
      const input = title();
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      set?.call(input, "Mine");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => readme().click());
    await act(async () => button("Add metro map")?.click());
    await flush();
    expect(typed.onAdd).toHaveBeenCalledWith({ title: "Mine", readme: false });
  });

  it("F-712 step 5 FI-50: with no manifest.name the Title starts from the project's name", async () => {
    await show({ title: null });
    expect(title().value).toBe("My project");
  });

  it("F-712 step 5 FI-50: an existing map shows an inline error and disables Add metro map", async () => {
    await show({ current: "old\n" });
    const note = host.querySelector(".dialog-note.is-danger");
    expect(note?.textContent).toBe(
      "assets/metro_map.mmd already exists. Use Regenerate instead.",
    );
    const add = button("Add metro map") as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(add.getAttribute("aria-describedby")).toBe(note?.id);
  });
});
