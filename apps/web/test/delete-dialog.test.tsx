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
const type = (value: string) =>
  act(async () => {
    const input = host.querySelector('input[type="text"]') as HTMLInputElement;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("F-712 delete project", () => {
  it('F-712 step 6: Delete asks "Delete <name>?", the primary reads Delete project and stays disabled until the exact name is typed', async () => {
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
    const primary = host.querySelector(".btn-danger") as HTMLButtonElement;
    expect(primary.textContent).toBe("Delete project");
    expect(primary.disabled).toBe(true);
    await type("rnaseq-li");
    expect(primary.disabled).toBe(true);
    await type("RNASEQ-LITE");
    expect(primary.disabled).toBe(true);
    // Enter submits only when the names match
    const form = host.querySelector("form") as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(onConfirm).not.toHaveBeenCalled();
    await type("  rnaseq-lite ");
    expect(primary.disabled).toBe(false);
    await act(async () => primary.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(host.querySelector("label")?.textContent).toBe(
      "Type the project name to confirm",
    );
  });
});
