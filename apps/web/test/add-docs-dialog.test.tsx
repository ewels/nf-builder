// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddDocsDialog } from "../src/project/add-docs-dialog";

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
  [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.startsWith(name),
  );

let keys = 0;
async function show(over: Partial<Parameters<typeof AddDocsDialog>[0]> = {}) {
  const props = {
    preview: async () => ({
      revision: 1,
      creates: [".github/workflows/docs.yml", "docs/output.md"],
      readme: true,
      kept: ["docs/usage.md"],
    }),
    onAdd: vi.fn(async () => undefined),
    onClose: vi.fn(),
    ...over,
  };
  await act(async () => root.render(<AddDocsDialog key={keys++} {...props} />));
  await flush();
  return props;
}

describe("F-606 add docs dialog", () => {
  it('F-712 step 5 F-606 FI-43: files with + New or ✓ Kept as it is, the README row, the Pages info note, the primary "Add 2 files"; Cancel adds nothing', async () => {
    const props = await show();
    const text = host.textContent ?? "";
    expect(text).toContain(".github/workflows/docs.yml");
    expect(text).toContain("docs/output.md");
    expect(text).toContain("Section added");
    expect(text).toContain("Kept as it is");
    expect(text).toContain("docs/usage.md");
    expect(text).toContain(
      "After pushing, turn on GitHub Pages with the source set to GitHub Actions.",
    );
    expect(host.querySelector(".dialog-note.is-info")).not.toBeNull();
    expect(
      [...host.querySelectorAll(".dialog-file-list .status")].map(
        (e) => e.textContent,
      ),
    ).toEqual(["New", "New", "Section added", "Kept as it is"]);
    expect(button("Add")?.textContent).toBe("Add 2 files");
    expect(
      host.querySelector('a[href="https://github.com/ewels/nf-docs"]'),
    ).not.toBeNull();
    await act(async () => button("Cancel")?.click());
    expect(props.onAdd).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
    await act(async () => button("Add")?.click());
    await flush();
    expect(props.onAdd).toHaveBeenCalledTimes(1);
  });

  it("F-606 FI-43: a refused add shows the message and stays open; nothing to add disables Add", async () => {
    const props = await show({
      onAdd: vi.fn(async () => {
        throw new Error("Docs publishing is already set up.");
      }),
    });
    await act(async () => button("Add")?.click());
    await flush();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "already set up",
    );
    expect(props.onClose).not.toHaveBeenCalled();
    await show({
      preview: async () => ({
        revision: 1,
        creates: [],
        readme: false,
        kept: ["docs/usage.md"],
      }),
    });
    expect((button("Add") as HTMLButtonElement).disabled).toBe(true);
  });
});
