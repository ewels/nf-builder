// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValueModeField } from "../src/ui/value-mode-field";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (props: Partial<Parameters<typeof ValueModeField>[0]> = {}) =>
  act(async () =>
    root.render(
      <ValueModeField
        label="Value of container"
        field="directives.0.args"
        value="quay.io/x"
        mode="string"
        modes={["string", "expression"]}
        onChange={() => undefined}
        {...props}
      />,
    ),
  );

describe("F-318 value mode field", () => {
  it("F-318 QA-11: the Expression toggle is a pressed button named with the field", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const toggle = host.querySelector("button") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.getAttribute("aria-label")).toBe(
      "Expression for Value of container",
    );
    await act(async () => toggle.click());
    expect(onChange).toHaveBeenCalledWith({
      mode: "expression",
      text: "'quay.io/x'",
    });
    await render({ mode: "expression", value: "'quay.io/x'" });
    const pressed = host.querySelector("button") as HTMLButtonElement;
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    expect(host.querySelector("input")?.className).toContain("mono");
  });

  it("F-318 QA-11: outputs offer File, Files, Text and Expression in a select", async () => {
    const onChange = vi.fn();
    await render({
      label: "Output value",
      field: "outputs.0.value",
      mode: "file",
      value: "*.html",
      modes: ["file", "files", "string", "expression"],
      onChange,
    });
    const select = host.querySelector("select") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "File",
      "Files",
      "Text",
      "Expression",
    ]);
    expect(select.getAttribute("aria-label")).toBe("Kind of Output value");
    expect(host.querySelector("button")).toBeNull();
    await act(async () => {
      select.value = "expression";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith({
      mode: "expression",
      text: "file('*.html')",
    });
  });

  it("F-318 UX-44 QA-11: the problem is described and marks the input", async () => {
    await render({ problem: "Enter a value" });
    const input = host.querySelector("input") as HTMLInputElement;
    expect(input.getAttribute("data-field")).toBe("directives.0.args");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const id = input.getAttribute("aria-describedby")?.split(" ")[0] ?? "";
    expect(host.querySelector(`#${CSS.escape(id)}`)?.textContent).toBe(
      "Enter a value",
    );
  });

  it("F-318 UX-41: the hint shows for $ and is described", async () => {
    await render({ hint: "Written as plain text" });
    const input = host.querySelector("input") as HTMLInputElement;
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(
      ids.some(
        (id) =>
          host.querySelector(`#${CSS.escape(id)}`)?.textContent ===
          "Written as plain text",
      ),
    ).toBe(true);
  });

  it("F-318 UX-51: no placeholder holds a value", async () => {
    await render();
    expect(host.querySelector("[placeholder]")).toBeNull();
  });
});
