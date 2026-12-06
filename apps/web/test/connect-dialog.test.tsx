// @vitest-environment jsdom
import type { ConnectChoice } from "@nf-builder/engine";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ConnectDialog } from "../src/canvas/connect-dialog";
import { press } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const choices: ConnectChoice[] = [
  {
    kind: "port",
    node: "a",
    port: "sample",
    label: "DESCRIBE · sample",
    status: "ok",
    reason: null,
  },
  {
    kind: "port",
    node: "b",
    port: "x",
    label: "TALLY · x",
    status: "mismatch",
    reason: "That is a type error.",
  },
  {
    kind: "port",
    node: "c",
    port: "y",
    label: "SAY · y",
    status: "refused",
    reason: "It would make a cycle.",
  },
];

function mount(onChoose = vi.fn(), onClose = vi.fn()) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <ConnectDialog
        from={{ node: "p", port: "out" }}
        outputs={[{ id: "out", label: "out" }]}
        choices={choices}
        onFrom={() => undefined}
        onChoose={onChoose}
        onClose={onClose}
      />,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  return { onChoose, onClose };
}

describe("F-701 connect dialog", () => {
  it("F-701 QA-11: refused choices aria-disabled and described; Escape calls onClose", () => {
    const { onClose } = mount();
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options.map((o) => o.getAttribute("aria-disabled"))).toEqual([
      null,
      null,
      "true",
    ]);
    expect(options[2]?.textContent).toContain("It would make a cycle.");
    expect(options[1]?.textContent).toContain("That is a type error.");
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    act(() => {
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      dialog.close();
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("F-701 QA-11: Enter on the list connects the highlighted choice; a refused one is skipped", () => {
    const { onChoose } = mount();
    const list = document.querySelector('[role="listbox"]') as HTMLElement;
    press(list, "Enter");
    expect(onChoose).toHaveBeenCalledWith(choices[0]);
    press(list, "ArrowDown");
    press(list, "ArrowDown");
    press(list, "Enter");
    expect(onChoose).toHaveBeenLastCalledWith(choices[1]);
  });
});
