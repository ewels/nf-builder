// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteProjectDialog } from "../src/project/project-dialogs";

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

const meta = {
  id: "a",
  name: "rnaseq-lite",
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
};
describe("F-712 delete project", () => {
  it('F-712 step 6 UX-01 ADR 0126: Delete asks "Delete <name>?", Delete project is enabled with nothing typed and confirms, and Cancel has the focus', async () => {
    const onConfirm = vi.fn(async () => undefined);
    await act(async () =>
      root.render(
        <DeleteProjectDialog
          project={meta}
          onConfirm={onConfirm}
          onClose={() => undefined}
        />,
      ),
    );
    expect(host.querySelector("h2")?.textContent).toBe("Delete rnaseq-lite?");
    expect(host.querySelector('input[type="text"]')).toBeNull();
    const primary = host.querySelector(".btn-danger") as HTMLButtonElement;
    expect(primary.textContent).toBe("Delete project");
    expect(primary.disabled).toBe(false);
    expect(host.querySelector("button[data-autofocus]")?.textContent).toBe(
      "Cancel",
    );
    await act(async () => primary.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
