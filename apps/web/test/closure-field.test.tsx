// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.resetModules();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.doUnmock("../src/popup/closure-editor");
});

describe("F-305 closure field", () => {
  it("F-305 step 2: the field shows a text area until Monaco loads, then the Monaco editor with the same value; edits reach the draft", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.doMock("../src/popup/closure-editor", async () => {
      await gate;
      return {
        default: (props: { value: string; onChange: (v: string) => void }) => (
          <button
            type="button"
            className="monaco-editor"
            data-value={props.value}
            onClick={() => props.onChange(`${props.value}!`)}
          >
            editor
          </button>
        ),
      };
    });
    const { ClosureField } = await import("../src/popup/closure-field");
    const onChange = vi.fn();
    await act(async () =>
      root.render(
        <ClosureField
          value="n -> n"
          label="Closure of map"
          field="steps.0.closure"
          onChange={onChange}
        />,
      ),
    );
    const area = host.querySelector("textarea");
    expect(area?.value).toBe("n -> n");
    expect(area?.getAttribute("data-field")).toBe("steps.0.closure");
    expect(host.querySelector(".monaco-editor")).toBeNull();
    await act(async () => {
      release?.();
      await gate;
    });
    await vi.waitFor(() =>
      expect(host.querySelector(".monaco-editor")).not.toBeNull(),
    );
    expect(host.querySelector("textarea")).toBeNull();
    expect(
      host.querySelector(".monaco-editor")?.getAttribute("data-value"),
    ).toBe("n -> n");
    act(() => {
      (host.querySelector(".monaco-editor") as HTMLElement).click();
    });
    expect(onChange).toHaveBeenCalledWith("n -> n!");
  });

  it("F-305: the text area takes edits and shows a refusal's message; a chunk that fails to load leaves it in place", async () => {
    vi.doMock("../src/popup/closure-editor", () => {
      throw new Error("no chunk");
    });
    const { ClosureField } = await import("../src/popup/closure-field");
    const onChange = vi.fn();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await act(async () =>
      root.render(
        <ClosureField
          value="x"
          label="Closure of map"
          field="steps.0.closure"
          invalid="Bad closure."
          onChange={onChange}
        />,
      ),
    );
    await vi.waitFor(() =>
      expect(host.querySelector("textarea")).not.toBeNull(),
    );
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.getAttribute("aria-invalid")).toBe("true");
    expect(host.textContent).toContain("Bad closure.");
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set?.call(area, "y");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith("y");
    spy.mockRestore();
  });
});
