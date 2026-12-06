// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { FormRow } from "../src/ui/form-row";
import { Select } from "../src/ui/select";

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

describe("F-707 FormRow (QA-10)", () => {
  it("F-707 QA-10: the label is for the control, which gets its id, labelledby, description and invalid state", () => {
    mount(
      <FormRow label="Name" required help="Letters only" error="Too short">
        {(c) => (
          <input
            id={c.id}
            aria-labelledby={c.labelId}
            aria-describedby={c.describedBy}
            aria-invalid={c.invalid}
            aria-required={c.required}
          />
        )}
      </FormRow>,
    );
    const input = document.querySelector("input") as HTMLInputElement;
    const label = document.querySelector("label") as HTMLLabelElement;
    expect(label.htmlFor).toBe(input.id);
    expect(input.getAttribute("aria-labelledby")).toBe(label.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-required")).toBe("true");
    const described = (input.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["Letters only", "Too short"]);
    // the asterisk is for the eye only
    expect(label.querySelector('[aria-hidden="true"]')?.textContent).toBe("*");
  });

  it("F-707 QA-10: without help, error or required the control carries none of them", () => {
    mount(
      <FormRow label="Name">
        {(c) => (
          <input
            id={c.id}
            aria-describedby={c.describedBy}
            aria-invalid={c.invalid}
          />
        )}
      </FormRow>,
    );
    const input = document.querySelector("input") as HTMLInputElement;
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(document.querySelector(".req")).toBeNull();
  });

  it("F-707 QA-10: stacked puts the label above, and the action sits after the control", () => {
    mount(
      <FormRow
        label="Type"
        stacked
        action={<button type="button">Remove</button>}
      >
        {(c) => <input id={c.id} />}
      </FormRow>,
    );
    const row = document.querySelector(".form-row") as HTMLElement;
    expect(row.className).toContain("form-row-stack");
    expect([...row.children].map((c) => c.tagName)).toEqual([
      "LABEL",
      "INPUT",
      "BUTTON",
    ]);
  });

  it("F-707 QA-10: a Select is named by the row's label", () => {
    mount(
      <FormRow label="Version">
        {(c) => (
          <Select
            id={c.id}
            aria-labelledby={c.labelId}
            value="a"
            options={[{ value: "a", label: "A" }]}
            onChange={() => {}}
          />
        )}
      </FormRow>,
    );
    const trigger = document.querySelector('[role="combobox"]') as HTMLElement;
    expect(
      document.getElementById(trigger.getAttribute("aria-labelledby") ?? "")
        ?.textContent,
    ).toBe("Version");
  });

  it("F-715: announce puts role=alert on the error", () => {
    const host = mount(
      <>
        <FormRow label="A" error="Plain">
          {(c) => <input id={c.id} />}
        </FormRow>
        <FormRow label="B" error="Loud" announce>
          {(c) => <input id={c.id} />}
        </FormRow>
      </>,
    );
    const errors = [...host.querySelectorAll(".error")];
    expect(errors.map((e) => e.getAttribute("role"))).toEqual([null, "alert"]);
  });
});
