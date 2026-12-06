// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegenerateDialog } from "../src/metro/regenerate-dialog";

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
    await new Promise((r) => setTimeout(r, 20));
  });
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.startsWith(name),
  );

async function show(generated: string | null = "new\n") {
  const props = {
    preview: async () => ({
      revision: 1,
      current: "mine\n",
      generated,
      stations: 2,
      title: null,
      handEdited: true,
    }),
    onRegenerate: vi.fn(async () => undefined),
    onClose: vi.fn(),
  };
  await act(async () => root.render(<RegenerateDialog {...props} />));
  await flush();
  return props;
}

describe("F-607 regenerate dialog", () => {
  it("F-712 step 4 F-607 FI-52: shows a unified diff with assets/metro_map.mmd above it; Regenerate calls onRegenerate; Cancel changes nothing", async () => {
    const props = await show();
    const diff = host.querySelector("[data-testid=metro-diff]");
    expect(diff?.querySelector(".unified-diff-path")?.textContent).toBe(
      "assets/metro_map.mmd",
    );
    expect(diff?.querySelector(".diff-del .text")?.textContent).toBe("mine");
    expect(diff?.querySelector(".diff-add .text")?.textContent).toBe("new");
    await act(async () => button("Cancel")?.click());
    expect(props.onRegenerate).not.toHaveBeenCalled();
    const again = await show();
    await act(async () => button("Regenerate")?.click());
    await flush();
    expect(again.onRegenerate).toHaveBeenCalledOnce();
    expect(again.onClose).toHaveBeenCalled();
  });

  it("F-607 FI-52: a map that is already current can't be regenerated", async () => {
    await show("mine\n");
    expect(host.textContent).toContain("already up to date");
    expect((button("Regenerate") as HTMLButtonElement).disabled).toBe(true);
  });
});
