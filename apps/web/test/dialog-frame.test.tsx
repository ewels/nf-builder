// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DialogFooter, DialogHead, focusInitial } from "../src/ui/dialog-frame";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
function mount(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  mounted.push(() => act(() => root.unmount()));
  return host;
}
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

describe("F-712 dialog frame", () => {
  it("F-712 step 1 ADR-0103 QA-10: DialogHead renders the title as the h2 and an × icon button named Close with aria-keyshortcuts Escape that calls onClose", () => {
    const onClose = vi.fn();
    const host = mount(
      <DialogHead titleId="t" title="Rename project" onClose={onClose} />,
    );
    const head = host.querySelector(".dialog-head");
    expect(head).not.toBeNull();
    const h2 = head?.querySelector("h2");
    expect(h2?.id).toBe("t");
    expect(h2?.textContent).toBe("Rename project");
    const close = head?.querySelector("button") as HTMLButtonElement;
    expect(close.classList.contains("icon-btn")).toBe(true);
    expect(close.getAttribute("aria-label")).toBe("Close");
    expect(close.getAttribute("aria-keyshortcuts")).toBe("Escape");
    act(() => close.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("F-712 step 1 ADR-0103: DialogFooter puts the hint first, then the actions", () => {
    const host = mount(
      <DialogFooter hint="Stored in this browser only">
        <button type="button">Cancel</button>
        <button type="submit">Create</button>
      </DialogFooter>,
    );
    const footer = host.querySelector(".dialog-buttons") as HTMLElement;
    const kids = [...footer.children];
    expect(kids[0]?.className).toBe("dialog-hint");
    expect(kids[0]?.textContent).toBe("Stored in this browser only");
    expect(kids.slice(1).map((k) => k.textContent)).toEqual([
      "Cancel",
      "Create",
    ]);
    const none = mount(
      <DialogFooter>
        <button type="button">OK</button>
      </DialogFooter>,
    );
    expect(none.querySelector(".dialog-hint")).toBeNull();
  });

  it("F-712 step 1 QA-10 WCAG-2.4.3: focusInitial focuses [data-autofocus], else the body's first control, else the footer's first button, never the head's ×", () => {
    const build = (body: React.ReactNode) =>
      mount(
        <dialog open className="dialog">
          <DialogHead titleId="t" title="T" onClose={() => {}} />
          <div className="dialog-body">{body}</div>
          <DialogFooter>
            <button type="button" data-id="cancel">
              Cancel
            </button>
            <button type="button">Go</button>
          </DialogFooter>
        </dialog>,
      );
    let host = build(
      <>
        <input data-id="first" />
        <input data-id="auto" data-autofocus />
      </>,
    );
    focusInitial(host.querySelector("dialog") as HTMLDialogElement);
    expect((document.activeElement as HTMLElement).dataset.id).toBe("auto");

    host = build(
      <>
        <p>text</p>
        <input data-id="first2" />
      </>,
    );
    const second = host.querySelector("dialog") as HTMLDialogElement;
    focusInitial(second);
    expect((document.activeElement as HTMLElement).dataset.id).toBe("first2");

    host = build(<p>Nothing to focus</p>);
    focusInitial(host.querySelector("dialog") as HTMLDialogElement);
    expect((document.activeElement as HTMLElement).dataset.id).toBe("cancel");
  });

  it("F-712 step 1 QA-10 WCAG-2.4.3: with nothing to focus in the body or the footer, focusInitial focuses the body, never the head's ×", () => {
    const host = mount(
      <dialog open className="dialog">
        <DialogHead titleId="t" title="T" onClose={() => {}} />
        <div className="dialog-body">
          <p>Nothing to focus</p>
        </div>
        <DialogFooter>
          <button type="button" disabled>
            Wait
          </button>
        </DialogFooter>
      </dialog>,
    );
    focusInitial(host.querySelector("dialog") as HTMLDialogElement);
    expect((document.activeElement as HTMLElement).className).toBe(
      "dialog-body",
    );
    const bare = mount(
      <dialog open className="dialog">
        <DialogHead titleId="t" title="T" onClose={() => {}} />
      </dialog>,
    );
    const dialog = bare.querySelector("dialog") as HTMLDialogElement;
    focusInitial(dialog);
    expect(document.activeElement).toBe(dialog);
  });

  it("ADR 0126 WCAG-2.4.3: a control focused initially keeps no tabindex, so it stays in the tab order; a container target gets tabindex -1", () => {
    const host = mount(
      <dialog open className="dialog">
        <DialogHead titleId="t" title="T" onClose={() => {}} />
        <div className="dialog-body">
          <p>Sure?</p>
        </div>
        <DialogFooter>
          <button type="button" data-id="cancel">
            Cancel
          </button>
        </DialogFooter>
      </dialog>,
    );
    focusInitial(host.querySelector("dialog") as HTMLDialogElement);
    const cancel = document.activeElement as HTMLElement;
    expect(cancel.dataset.id).toBe("cancel");
    expect(cancel.hasAttribute("tabindex")).toBe(false);
    const bare = mount(
      <dialog open className="dialog">
        <div className="dialog-body">
          <p>Nothing</p>
        </div>
      </dialog>,
    );
    focusInitial(bare.querySelector("dialog") as HTMLDialogElement);
    expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  });
});
