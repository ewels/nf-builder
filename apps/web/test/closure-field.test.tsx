// @vitest-environment jsdom
import { act, useEffect } from "react";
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

interface EditorProps {
  value: string;
  onChange: (v: string) => void;
  visible: boolean;
  onReady: () => void;
  onFail: () => void;
}

/** A closure editor standing in for Monaco: it reports ready or failed on mount, once `gate` opens. */
function mockEditor(gate: Promise<void>, outcome: "ready" | "fail" = "ready") {
  vi.doMock("../src/popup/closure-editor", async () => {
    await gate;
    return {
      default: (props: EditorProps) => {
        const { onReady, onFail } = props;
        useEffect(() => {
          if (outcome === "ready") onReady();
          else onFail();
        }, [onReady, onFail]);
        return props.visible ? (
          <button
            type="button"
            className="monaco-editor"
            data-value={props.value}
            onClick={() => props.onChange(`${props.value}!`)}
          >
            editor
          </button>
        ) : null;
      },
    };
  });
}
const gated = () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, release };
};
const mount = async (onChange = vi.fn(), invalid?: string) => {
  const { ClosureField } = await import("../src/popup/closure-field");
  await act(async () =>
    root.render(
      <ClosureField
        value="n -> n"
        label="Closure of map"
        field="steps.0.closure"
        invalid={invalid}
        onChange={onChange}
      />,
    ),
  );
  return onChange;
};

describe("F-305 closure field", () => {
  it("F-305 step 2: the field shows a text area until Monaco is ready, then the Monaco editor with the same value; edits reach the draft", async () => {
    const { gate, release } = gated();
    mockEditor(gate);
    const onChange = await mount();
    expect(host.querySelector("textarea")?.value).toBe("n -> n");
    expect(host.querySelector(".monaco-editor")).toBeNull();
    await act(async () => {
      release();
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

  it("F-305 QA-11: the swap waits while the text area has the focus, so typing and focus are not lost", async () => {
    const { gate, release } = gated();
    mockEditor(gate);
    await mount();
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    act(() => area.focus());
    await act(async () => {
      release();
      await gate;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(host.querySelector("textarea")).toBe(area);
    expect(document.activeElement).toBe(area);
    act(() => area.blur());
    await vi.waitFor(() =>
      expect(host.querySelector(".monaco-editor")).not.toBeNull(),
    );
  });

  it("F-305: the text area takes edits and links a refusal's message with aria-describedby; a chunk that fails to load leaves it in place", async () => {
    vi.doMock("../src/popup/closure-editor", () => {
      throw new Error("no chunk");
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const onChange = await mount(vi.fn(), "Bad closure.");
    await vi.waitFor(() =>
      expect(host.querySelector("textarea")).not.toBeNull(),
    );
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.getAttribute("aria-invalid")).toBe("true");
    const message = host.querySelector(
      `#${CSS.escape(area.getAttribute("aria-describedby") ?? "none")}`,
    );
    expect(message?.textContent).toBe("Bad closure.");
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

  it("F-305: an editor that can't be made (the language or the editor fails) leaves the text area", async () => {
    const { gate, release } = gated();
    mockEditor(gate, "fail");
    await mount();
    await act(async () => {
      release();
      await gate;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(host.querySelector("textarea")).not.toBeNull();
    expect(host.querySelector(".monaco-editor")).toBeNull();
  });
});
