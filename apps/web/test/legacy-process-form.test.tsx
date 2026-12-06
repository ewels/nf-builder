// @vitest-environment jsdom
import type {
  FormChoices,
  LegacyProcessForm,
  TypedProcessForm,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigureForm } from "../src/popup/configure-form";
import { draftProblems } from "../src/popup/popup-store";
import { optionValues, pickOption } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const form: LegacyProcessForm = {
  kind: "legacyProcess",
  name: "LEGACY_COUNT",
  description: "Counts reads.",
  docKept: [],
  inputs: [
    {
      origin: 0,
      kind: "qualified",
      qualifier: "tuple",
      arg: "",
      options: "",
      components: [
        { qualifier: "val", arg: "meta", options: "" },
        { qualifier: "path", arg: "reads", options: "" },
      ],
      description: "",
    },
    {
      origin: 1,
      kind: "qualified",
      qualifier: "val",
      arg: "args",
      options: "",
      components: [],
      description: "The arguments",
    },
    { origin: 2, kind: "code", text: "file old" },
  ],
  outputs: [
    {
      origin: 0,
      kind: "qualified",
      qualifier: "path",
      arg: "'versions.txt'",
      options: "",
      components: [],
      emit: "versions",
      optional: false,
      topic: "",
      description: "",
    },
  ],
  directives: [
    {
      origin: 0,
      kind: "named",
      name: "cpus",
      mode: "expression",
      args: "1",
      deprecated: false,
      known: true,
    },
  ],
  script: { label: "script", text: '"""\nwc -l\n"""' },
  stub: null,
  kept: ["when: section"],
};
const choices: FormChoices = {
  directives: [
    {
      name: "cpus",
      summary: "CPUs.",
      kind: "integer",
      mode: "expression",
      defaultArgs: "1",
    },
  ],
  stage: [],
  types: [],
  qualifiers: {
    inputs: ["each", "env", "path", "stdin", "tuple", "val"],
    outputs: ["env", "eval", "path", "stdout", "tuple", "val"],
  },
};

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

const render = (props: Partial<Parameters<typeof ConfigureForm>[0]> = {}) =>
  act(async () =>
    root.render(
      <ConfigureForm
        draft={form}
        choices={choices}
        fields={[]}
        onChange={() => undefined}
        {...props}
      />,
    ),
  );
const field = (name: string) =>
  host.querySelector(`[data-field="${name}"]`) as HTMLElement;
const typeInto = async (name: string, value: string) => {
  const input = field(name) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const button = (label: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent === label || b.getAttribute("aria-label") === label,
  ) as HTMLButtonElement;
const last = (onChange: ReturnType<typeof vi.fn>): LegacyProcessForm =>
  onChange.mock.calls.at(-1)?.[0](form) as LegacyProcessForm;

describe("F-306 legacy process form", () => {
  it("F-306 UX-41 UX-42: the sections are name, description, inputs, outputs, directives, script and stub, and there is no kind control and no migration", async () => {
    await render();
    expect(
      [
        ...host.querySelectorAll(
          ".popup-section:first-of-type .form-row > label",
        ),
      ].map((l) => l.textContent),
    ).toEqual(["Name", "Description"]);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Inputs",
      "Outputs",
      "Directives",
      "Script",
      "Stub",
    ]);
    expect(host.querySelector('input[type="radio"]')).toBeNull();
    expect(host.textContent?.toLowerCase()).not.toContain("migrate");
    expect(host.textContent).toContain("Kept as written: when: section");
    // a deprecated qualifier is kept as written
    expect(host.textContent).toContain("file old");
  });

  it("F-306 UX-41: the qualifier select lists the catalogue's non-deprecated qualifiers, inputs and outputs apart", async () => {
    await render();
    const options = (name: string) => optionValues(field(name));
    expect(field("inputs.1.qualifier").getAttribute("role")).toBe("combobox");
    expect(options("inputs.1.qualifier")).toEqual(choices.qualifiers?.inputs);
    expect(options("outputs.0.qualifier")).toEqual(choices.qualifiers?.outputs);
    expect(options("inputs.1.qualifier")).not.toContain("file");
  });

  it("F-306 UX-41: a tuple row edits its components, adds and removes them", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    expect((field("inputs.0.components.1.arg") as HTMLInputElement).value).toBe(
      "reads",
    );
    // a component can't itself be a tuple or an each
    expect(
      optionValues(field("inputs.0.components.0.qualifier")).filter(
        (v) => v === "tuple" || v === "each",
      ),
    ).toEqual([]);
    await typeInto("inputs.0.components.1.arg", "fastq");
    expect(last(onChange).inputs[0]).toMatchObject({
      components: [
        { qualifier: "val", arg: "meta" },
        { qualifier: "path", arg: "fastq" },
      ],
    });
    await act(async () => button("Add component to input 1").click());
    expect(
      (last(onChange).inputs[0] as unknown as { components: unknown[] })
        .components,
    ).toHaveLength(3);
    await act(async () => button("Remove component 1 of input 1").click());
    expect(last(onChange).inputs[0]).toMatchObject({
      components: [{ qualifier: "path", arg: "reads" }],
    });
  });

  it("F-306 UX-41: a plain row has a value and options; a new input starts as val with nothing in it", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    await typeInto("inputs.1.arg", "extra");
    expect(last(onChange).inputs[1]).toMatchObject({ arg: "extra" });
    await typeInto("inputs.1.options", "arity: '1'");
    expect(last(onChange).inputs[1]).toMatchObject({ options: "arity: '1'" });
    await act(async () => button("Add input").click());
    expect(last(onChange).inputs[3]).toEqual({
      origin: null,
      kind: "qualified",
      qualifier: "val",
      arg: "",
      options: "",
      components: [],
      description: "",
    });
  });

  it("F-306 UX-41: switching a row to tuple gives it a component and clears its value", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    pickOption(field("inputs.1.qualifier"), "tuple");
    expect(last(onChange).inputs[1]).toMatchObject({
      qualifier: "tuple",
      arg: "",
      components: [{ qualifier: "val", arg: "args", options: "" }],
    });
  });

  it("F-306 UX-41 LA-21: an output row has emit, optional and topic fields and a description", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    await typeInto("outputs.0.emit", "log");
    expect(last(onChange).outputs[0]).toMatchObject({ emit: "log" });
    await act(async () => (field("outputs.0.optional") as HTMLElement).click());
    expect(last(onChange).outputs[0]).toMatchObject({ optional: true });
    await typeInto("outputs.0.topic", "versions");
    expect(last(onChange).outputs[0]).toMatchObject({ topic: "versions" });
    await typeInto("outputs.0.description", "The versions file");
    expect(last(onChange).outputs[0]).toMatchObject({
      description: "The versions file",
    });
  });

  it("F-306 UX-46 LA-50: only a line that declares an identifier has a description field", async () => {
    await render();
    expect(field("inputs.1.description")).not.toBeNull();
    // a tuple declares several names and a code row none
    expect(field("inputs.0.description")).toBeNull();
    expect(field("inputs.2.description")).toBeNull();
  });

  it("F-306 UX-44: field problems mark the qualifier fields and a disabled form disables its fieldsets", async () => {
    await render({
      fields: [
        {
          field: { section: "inputs", row: 0, part: "components.1.arg" },
          message: "Enter a value for path.",
        },
      ],
    });
    expect(
      field("inputs.0.components.1.arg").getAttribute("aria-invalid"),
    ).toBe("true");
    expect(document.activeElement).toBe(field("inputs.0.components.1.arg"));
    await render({ disabled: true });
    expect(
      host.querySelector("fieldset.popup-form")?.hasAttribute("disabled"),
    ).toBe(true);
  });

  it("F-306 UX-44: the page flags an emit that isn't an identifier, a repeated emit and a repeated input name", () => {
    const bad: LegacyProcessForm = {
      ...form,
      inputs: [
        ...form.inputs.slice(0, 2),
        {
          origin: null,
          kind: "qualified",
          qualifier: "path",
          arg: "args",
          options: "",
          components: [],
          description: "",
        },
      ],
      outputs: [
        { ...(form.outputs[0] as object), emit: "not valid" },
        { ...(form.outputs[0] as object), emit: "versions" },
        { ...(form.outputs[0] as object), emit: "versions" },
      ] as unknown as LegacyProcessForm["outputs"],
    };
    const problems = draftProblems(bad);
    expect(problems.map((p) => p.field)).toEqual([
      { section: "inputs", row: 2, part: "arg" },
      { section: "outputs", row: 0, part: "emit" },
      { section: "outputs", row: 2, part: "emit" },
    ]);
    expect(draftProblems(form)).toEqual([]);
  });

  it("F-306 UX-41: the typed form is unchanged", async () => {
    // a typed draft still renders its own sections
    const typed = {
      kind: "typedProcess",
      name: "T",
      description: "",
      docKept: [],
      inputs: [],
      stage: [],
      outputs: [],
      topics: [],
      directives: [],
      script: { label: "script", text: "x" },
      stub: null,
      kept: [],
    } as TypedProcessForm;
    await render({ draft: typed });
    expect(
      [...host.querySelectorAll("h3")].map((h) => h.textContent),
    ).toContain("Stage");
  });

  it("F-711 step 7 UX-41: the legacy form uses the same rows, icon buttons and section heads", async () => {
    await render();
    const heads = [...host.querySelectorAll(".popup-section-head")];
    expect(
      heads.map((h) => [
        h.querySelector("h3")?.textContent,
        h.querySelector("button")?.textContent ?? null,
      ]),
    ).toEqual([
      ["Inputs", "Add input"],
      ["Outputs", "Add output"],
      ["Directives", "Add directive"],
      ["Script", null],
      ["Stub", "Add stub"],
    ]);
    const inputs = [...host.querySelectorAll("section")].find(
      (x) => x.querySelector("h3")?.textContent === "Inputs",
    ) as HTMLElement;
    expect(
      [...inputs.querySelectorAll(".decl-head span")]
        .map((x) => x.textContent)
        .filter(Boolean),
    ).toEqual(["Qualifier", "Value", "Options"]);
    expect(host.querySelector(".popup-field-label")).toBeNull();
    const row = inputs.querySelector("li") as HTMLElement;
    expect(row.querySelector(".grip")).not.toBeNull();
    const remove = row.querySelector(
      'button[aria-label^="Remove "]',
    ) as HTMLButtonElement;
    expect(remove.textContent).toBe("");
    // the component × is an icon button with the same name as before
    const component = button("Remove component 1 of input 1");
    expect(component.textContent).toBe("");
    expect(button("Add component to input 1").className).toContain("popup-add");
    // an output's emit, optional and topic sit on the second row under small mono labels
    const outputs = [...host.querySelectorAll("section")].find(
      (x) => x.querySelector("h3")?.textContent === "Outputs",
    ) as HTMLElement;
    const second = outputs.querySelector(".decl-description") as HTMLElement;
    expect(
      [...second.querySelectorAll(".popup-inline-label")].map(
        (x) => x.textContent,
      ),
    ).toEqual(["emit:", "topic:"]);
    expect(
      second.querySelector('[data-field="outputs.0.optional"]'),
    ).not.toBeNull();
  });
});
