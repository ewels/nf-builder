// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { addChips, ChipInput, chipKey } from "../src/ui/chip-input";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

function Harness({ initial }: { initial: readonly string[] }) {
  const [values, setValues] = useState(initial);
  return (
    <ChipInput
      label="Keywords"
      placeholder="Add keyword"
      values={values}
      onChange={setValues}
    />
  );
}

describe("F-716 chip input", () => {
  it("F-716 step 1 ADR-0103 FI-20: Enter and comma add a trimmed chip, a pasted 'a, b' adds two, empty and duplicate values are ignored, Backspace on an empty field removes the last chip and Backspace in text does not", () => {
    expect(chipKey("Enter", "  qc ", ["a"])).toEqual({
      values: ["a", "qc"],
      draft: "",
    });
    expect(chipKey(",", "qc", [])).toEqual({ values: ["qc"], draft: "" });
    expect(addChips("a, b", [])).toEqual(["a", "b"]);
    expect(addChips("  ", ["a"])).toEqual(["a"]);
    expect(addChips("a", ["a"])).toEqual(["a"]);
    expect(chipKey("Backspace", "", ["a", "b"])).toEqual({
      values: ["a"],
      draft: "",
    });
    expect(chipKey("Backspace", "x", ["a"])).toBeNull();
    expect(chipKey("Backspace", "", [])).toBeNull();
    expect(chipKey("a", "", ["a"])).toBeNull();
  });

  it("F-716 step 1 QA-10: chips render in a group named by the field, each with a Remove <value> button, and the field has the placeholder", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(() => act(() => root.unmount()));
    act(() => root.render(<Harness initial={["count", "qc"]} />));
    const group = host.querySelector('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("Keywords");
    expect(
      [...host.querySelectorAll(".chip")].map((c) => c.textContent),
    ).toEqual(["count×", "qc×"]);
    expect(host.querySelector("input")?.getAttribute("placeholder")).toBe(
      "Add keyword",
    );
    const remove = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove count"]',
    );
    expect(remove).not.toBeNull();
    act(() => remove?.click());
    expect(host.querySelectorAll(".chip")).toHaveLength(1);
  });
});
