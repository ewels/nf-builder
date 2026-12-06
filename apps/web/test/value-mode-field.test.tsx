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
  const segments = () =>
    [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')].map((r) => [
      r.textContent,
      r.getAttribute("aria-checked"),
    ]);

  it("F-318 QA-11: two modes are a String and Expr radio group named with the field", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const group = host.querySelector('[role="radiogroup"]') as HTMLElement;
    expect(group.getAttribute("aria-label")).toBe(
      "Value mode for Value of container",
    );
    expect(group.getAttribute("data-field")).toBe("directives.0.args.mode");
    expect(segments()).toEqual([
      ["String", "true"],
      ["Expr", "false"],
    ]);
    const expression = host.querySelectorAll<HTMLElement>('[role="radio"]')[1];
    await act(async () => expression?.click());
    expect(onChange).toHaveBeenCalledWith({
      mode: "expression",
      text: "'quay.io/x'",
    });
    await render({ mode: "expression", value: "'quay.io/x'" });
    expect(segments()).toEqual([
      ["String", "false"],
      ["Expr", "true"],
    ]);
    expect(host.querySelector("input")?.className).toContain("mono");
  });

  it("F-318 QA-11: outputs offer String, File, Files and Expr as one radio group", async () => {
    const onChange = vi.fn();
    await render({
      label: "Output value",
      field: "outputs.0.value",
      mode: "file",
      value: "*.html",
      modes: ["string", "file", "files", "expression"],
      onChange,
    });
    expect(segments().map((s) => s[0])).toEqual([
      "String",
      "File",
      "Files",
      "Expr",
    ]);
    const group = host.querySelector('[role="radiogroup"]') as HTMLElement;
    expect(group.getAttribute("aria-label")).toBe(
      "Value mode for Output value",
    );
    expect(group.getAttribute("data-field")).toBe("outputs.0.value.mode");
    expect(host.querySelector("select")).toBeNull();
    const expression = host.querySelectorAll<HTMLElement>('[role="radio"]')[3];
    await act(async () => expression?.click());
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

  it("F-318: the placeholder is a hint for the mode, never the field's value", async () => {
    await render();
    const input = host.querySelector("input") as HTMLInputElement;
    expect(input.placeholder).not.toBe("");
    expect(input.value).not.toBe(input.placeholder);
  });

  it("F-711 step 4 UX-41: modes read String, File, Files, Expr for outputs and String, Expr for directives; the segmented control precedes the input", async () => {
    await render({ modes: ["string", "file", "files", "expression"] });
    const labels = () =>
      [...host.querySelectorAll('[role="radio"]')].map((r) => r.textContent);
    expect(labels()).toEqual(["String", "File", "Files", "Expr"]);
    await render();
    expect(labels()).toEqual(["String", "Expr"]);
    const group = host.querySelector('[role="radiogroup"]') as HTMLElement;
    const input = host.querySelector("input") as HTMLInputElement;
    expect(
      group.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("F-711 step 4 UX-41: a form row's control gives the input its id, description and invalid mark", async () => {
    await render({
      hint: "Written as plain text",
      control: {
        id: "row-1",
        labelId: "row-1-label",
        describedBy: "row-1-error",
        invalid: true,
      },
    });
    const input = host.querySelector("input") as HTMLInputElement;
    expect(input.id).toBe("row-1");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")?.split(" ")[0]).toBe(
      "row-1-error",
    );
    expect(input.getAttribute("aria-describedby")).toContain("-hint");
    expect(host.querySelector(".popup-problem")).toBeNull();
  });
});
