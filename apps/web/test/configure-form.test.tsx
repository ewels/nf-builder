// @vitest-environment jsdom
import type {
  FieldProblem,
  FormChoices,
  TypedProcessForm,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigureForm } from "../src/popup/configure-form";
import { draftProblems } from "../src/popup/popup-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const form: TypedProcessForm = {
  kind: "typedProcess",
  name: "GREET",
  description: "Says hello.",
  docKept: [],
  inputs: [
    {
      origin: 0,
      kind: "named",
      name: "name",
      type: "String",
      nullable: false,
      description: "",
    },
    { origin: 1, kind: "code", text: "record(id: String)" },
  ],
  stage: [{ origin: 0, directive: "stageAs", args: "'x'" }],
  outputs: [
    {
      origin: 0,
      name: "text",
      type: "Path",
      mode: "expression",
      value: "file('a.txt')",
      description: "",
    },
  ],
  topics: [
    {
      origin: 0,
      kind: "emit",
      mode: "expression",
      value: "'v1'",
      topic: "versions",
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
    {
      origin: 1,
      kind: "named",
      name: "storeDir",
      mode: "expression",
      args: "'x'",
      deprecated: true,
      known: true,
    },
  ],
  script: { label: "script", text: "echo hi" },
  stub: "touch a.txt",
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
  stage: [{ name: "stageAs", hint: "stageAs(pattern)" }],
  types: ["Path", "String"],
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

describe("F-303 configure form", () => {
  it("F-303 step 4 UX-42: the form has no kind control, and the section heads are exactly UX-41's sections", async () => {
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
      "Stage",
      "Outputs",
      "Topics",
      "Directives",
      "Stub",
    ]);
    // the script is a form row with a 132 px label, not a section
    expect(
      [...host.querySelectorAll(".form-row > label")].map((l) => l.textContent),
    ).toContain("Script");
    // a value-mode radio group (data-field ends in .mode) is not a kind control
    expect(
      host.querySelector(
        'select, button[role="combobox"]:not([data-field$=".mode"])',
      ),
    ).toBeNull();
    expect(host.querySelector('input[type="radio"]')).toBeNull();
    expect(
      host.querySelector('[role="radiogroup"]:not([data-field$=".mode"])'),
    ).toBeNull();
    const labels = [...host.querySelectorAll("label, legend, h3")].map(
      (l) => l.textContent?.toLowerCase() ?? "",
    );
    expect(labels.some((t) => /\bkind\b/.test(t))).toBe(false);
  });

  it("F-303 UX-41: rows the form can't model show as written with a note, and the kept sections are listed", async () => {
    await render();
    expect(host.textContent).toContain("record(id: String)");
    expect(host.textContent).toContain(
      "Kept as written. Edit it in the Code tab.",
    );
    expect(host.textContent).toContain("Kept as written: when: section");
    expect(host.textContent).toContain("Deprecated");
  });

  it("F-710 step 3 UX-41: a record output renders as read-only code with no name, type or value field", async () => {
    const record = "record(\n  id: id,\n  reports: files('*.html'),\n)";
    await render({
      draft: {
        ...form,
        outputs: [
          {
            origin: 0,
            name: "",
            type: "",
            mode: "expression",
            value: record,
            description: "",
          },
        ],
      },
    });
    const outputs = [...host.querySelectorAll("section")].find(
      (f) => f.querySelector("h3")?.textContent === "Outputs",
    ) as HTMLElement;
    expect(outputs.querySelector("code")?.textContent).toBe(record);
    expect(outputs.textContent).toContain(
      "Kept as written. Edit it in the Code tab.",
    );
    expect(outputs.querySelector('[data-field^="outputs.0."]')).toBeNull();
    expect(outputs.querySelector("input, select, textarea")).toBeNull();
    expect(
      [...outputs.querySelectorAll("button")].map((b) => b.textContent),
    ).not.toContain("Remove");
  });

  it("F-303 UX-44: field problems mark their inputs aria-invalid, show their message and focus the first", async () => {
    const fields: FieldProblem[] = [
      {
        field: { section: "outputs", row: 0, part: "value" },
        message: "Not an expression.",
      },
      {
        field: { section: "inputs", row: 0, part: "name" },
        message: "Bad name.",
      },
    ];
    await render({ fields });
    const bad = [...host.querySelectorAll('[aria-invalid="true"]')];
    expect(bad).toHaveLength(2);
    expect(document.activeElement).toBe(
      host.querySelector('[data-field="outputs.0.value"]'),
    );
    const described = (document.activeElement as HTMLElement).getAttribute(
      "aria-describedby",
    );
    expect(host.querySelector(`#${described}`)?.textContent).toBe(
      "Not an expression.",
    );
  });

  it("F-303 UX-41: editing a field and the add and remove buttons report changes as draft functions", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const name = host.querySelector('[data-field="name"]') as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      set?.call(name, "SAY");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange.mock.calls.at(-1)?.[0](form)).toMatchObject({
      name: "SAY",
    });
    const button = (label: string) =>
      [...host.querySelectorAll("button")].find(
        (b) =>
          b.textContent === label || b.getAttribute("aria-label") === label,
      ) as HTMLButtonElement;
    await act(async () => button("Add input").click());
    const added = onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;
    expect(added.inputs).toHaveLength(3);
    expect(added.inputs[2]).toMatchObject({
      origin: null,
      kind: "named",
      nullable: false,
      description: "",
    });
    await act(async () => button("Remove name").click());
    const removed = onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;
    expect(removed.inputs).toHaveLength(1);
    await act(async () =>
      host.querySelector('[data-field="inputs.0.name"]')?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    const moved = onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;
    expect(moved.inputs.map((r) => r.origin)).toEqual([1, 0]);
  });

  it("F-311 UX-46: every named input and output row has a one-line Description field, and typing in it updates the draft", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const draftOf = (): TypedProcessForm =>
      (
        onChange.mock.calls.at(-1) as unknown as [
          (d: TypedProcessForm) => TypedProcessForm,
        ]
      )[0](form);
    const typeInto = async (name: string, value: string) => {
      const input = host.querySelector(
        `[data-field="${name}"]`,
      ) as HTMLInputElement;
      expect(input.tagName).toBe("INPUT");
      expect(input.type).toBe("text");
      await act(async () => {
        const set = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await typeInto("inputs.0.description", "Who to greet");
    expect(draftOf().inputs[0]).toMatchObject({ description: "Who to greet" });
    await typeInto("outputs.0.description", "The file");
    expect(draftOf().outputs[0]).toMatchObject({ description: "The file" });
    // the record input is a code row: no field
    expect(
      host.querySelector('[data-field="inputs.1.description"]'),
    ).toBeNull();
    expect(
      host
        .querySelector('[data-field="inputs.0.description"]')
        ?.getAttribute("aria-label"),
    ).toBe("Input description");
  });

  it("F-311 LA-50 UX-44: a refusal about a row's description marks that field", async () => {
    await render({
      fields: [
        {
          field: { section: "inputs", row: 0, part: "description" },
          message: "A description can't contain */.",
        },
      ],
    });
    const field = host.querySelector('[data-field="inputs.0.description"]');
    expect(field?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
  });

  it("F-303 UX-44: a disabled form (while applying) disables its fields and buttons", async () => {
    await render({ disabled: true });
    expect(
      host.querySelector("fieldset.popup-form")?.hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("F-318 configure form value modes", () => {
  const button = (label: string) =>
    [...host.querySelectorAll("button")].find(
      (b) => b.textContent === label || b.getAttribute("aria-label") === label,
    ) as HTMLButtonElement;
  const last = (onChange: ReturnType<typeof vi.fn>): TypedProcessForm =>
    onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;

  it("F-318 UX-41: a new input's type is empty", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    await act(async () => button("Add input").click());
    expect(last(onChange).inputs[2]).toMatchObject({ type: "" });
    expect(host.querySelector("[placeholder*='Path']")).toBeNull();
  });

  it("F-318 UX-41: a new output starts in file mode and a new topic in string mode", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    await act(async () => button("Add output").click());
    expect(last(onChange).outputs[1]).toMatchObject({
      mode: "file",
      value: "",
      description: "",
    });
    await act(async () => button("Add topic").click());
    expect(last(onChange).topics[1]).toMatchObject({
      mode: "string",
      value: "",
    });
  });

  it("F-318 UX-41: typing in a string-mode directive keeps the mode and shows the $ hint", async () => {
    const onChange = vi.fn();
    const named = {
      ...form,
      directives: [
        {
          origin: 0,
          kind: "named" as const,
          name: "container",
          mode: "string" as const,
          args: "a-$id",
          deprecated: false,
          known: true,
        },
      ],
    };
    await render({ draft: named, onChange });
    expect(host.textContent).toContain("$ isn't replaced");
    const input = host.querySelector(
      '[data-field="directives.0.args"]',
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, "plain");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(last(onChange).directives[0]).toMatchObject({
      mode: "string",
      args: "plain",
    });
  });

  it("F-318 UX-41: switching an output to files turns Path into Set<Path>", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const group = host.querySelector(
      '[data-field="outputs.0.value.mode"]',
    ) as HTMLElement;
    const files = [
      ...group.querySelectorAll<HTMLElement>('[role="radio"]'),
    ].find((r) => r.textContent === "Files");
    await act(async () => files?.click());
    expect(last(onChange).outputs[0]).toMatchObject({
      mode: "files",
      type: "Set<Path>",
    });
  });
});

describe("F-303 draft problems", () => {
  it("F-303 UX-44: names must be identifiers and unique, and directives need a value", () => {
    const bad: TypedProcessForm = {
      ...form,
      name: "1x",
      inputs: [
        {
          origin: null,
          kind: "named",
          name: "a",
          type: "String",
          nullable: false,
          description: "",
        },
        {
          origin: null,
          kind: "named",
          name: "a",
          type: "String",
          nullable: false,
          description: "",
        },
        {
          origin: null,
          kind: "named",
          name: "",
          type: "String",
          nullable: false,
          description: "",
        },
      ],
      outputs: [
        {
          origin: null,
          name: "o",
          type: "",
          mode: "expression",
          value: "x",
          description: "",
        },
        {
          origin: null,
          name: "o",
          type: "",
          mode: "expression",
          value: "y",
          description: "",
        },
      ],
      directives: [
        {
          origin: null,
          kind: "named",
          name: "container",
          mode: "expression",
          args: " ",
          deprecated: false,
          known: true,
        },
      ],
    };
    const messages = draftProblems(bad).map((p) => [
      p.field.section,
      p.field.row,
      p.message,
    ]);
    expect(messages).toEqual([
      ["name", null, expect.stringContaining("isn't a valid name")],
      ["inputs", 1, "Another input is already called a."],
      ["inputs", 2, "Enter a name for the input."],
      ["outputs", 1, "Another output is already called o."],
      ["directives", 0, "Enter a value for container."],
    ]);
    expect(draftProblems(form)).toEqual([]);
  });

  it("F-711 step 2 UX-41: Add buttons sit in section heads", async () => {
    await render();
    const heads = [...host.querySelectorAll(".popup-section-head")];
    const adds = heads.map((h) => [
      h.querySelector("h3")?.textContent,
      h.querySelector("button")?.textContent ?? null,
    ]);
    expect(adds).toEqual([
      ["Inputs", "Add input"],
      ["Stage", "Add stage entry"],
      ["Outputs", "Add output"],
      ["Topics", "Add topic"],
      ["Directives", "Add directive"],
      ["Stub", null],
    ]);
    for (const h of heads) {
      const section = h.closest("section");
      expect(section?.getAttribute("aria-labelledby")).toBe(
        h.querySelector("h3")?.id,
      );
    }
    expect(host.querySelector("legend")).toBeNull();
  });

  it("F-711 step 3 UX-41: one Name/Type header, no visible per-row labels, × named Remove <name>", async () => {
    await render();
    const inputs = [...host.querySelectorAll("section")].find(
      (s) => s.querySelector("h3")?.textContent === "Inputs",
    ) as HTMLElement;
    expect(
      [...inputs.querySelectorAll(".decl-head span")]
        .map((s) => s.textContent)
        .filter(Boolean),
    ).toEqual(["Name", "Type"]);
    // the fields are named for assistive technology, not by a visible label in every row
    expect(host.querySelector(".popup-field-label")).toBeNull();
    expect(
      inputs
        .querySelector('[data-field="inputs.0.name"]')
        ?.getAttribute("aria-label"),
    ).toBe("Input name");
    const item = inputs.querySelector("li") as HTMLElement;
    // the list item stays a list item; the group carrying the row's name is the grid inside it
    expect(item.getAttribute("role")).toBeNull();
    const row = item.querySelector('[role="group"]') as HTMLElement;
    expect(row.getAttribute("aria-label")).toBe("input name");
    const remove = row.querySelector('button[aria-label="Remove name"]');
    expect(remove?.textContent).toBe("");
    expect(row.querySelector(".grip")).not.toBeNull();
    // the description row sits under the name and type, with Nullable on it
    const description = row.querySelector(".decl-description") as HTMLElement;
    expect(
      description.querySelector('[data-field="inputs.0.description"]'),
    ).not.toBeNull();
    expect(description.textContent).toContain("Nullable");
    // a row the form keeps as code has no grip, no × and no fields
    const kept = inputs.querySelectorAll("li")[1] as HTMLElement;
    expect(kept.querySelector("button, input")).toBeNull();
  });

  it("F-711 step 6 QA-11: Alt+Up/Down move a row once, keep focus and announce it", async () => {
    const onChange = vi.fn();
    const two: TypedProcessForm = {
      ...form,
      inputs: [
        ...form.inputs.slice(0, 1),
        {
          origin: 1,
          kind: "named",
          name: "sample",
          type: "Path",
          nullable: false,
          description: "",
        },
      ],
    };
    await render({ draft: two, onChange });
    const press = (el: Element | null, key: string) =>
      act(async () => {
        el?.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            altKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    const nameAt = (i: number) =>
      host.querySelector<HTMLInputElement>(`[data-field="inputs.${i}.name"]`);
    nameAt(0)?.focus();
    // Alt+Up on the first row does nothing
    await press(nameAt(0), "ArrowUp");
    expect(onChange).not.toHaveBeenCalled();
    await press(nameAt(0), "ArrowDown");
    expect(onChange).toHaveBeenCalledTimes(1);
    const moved = onChange.mock.calls[0]?.[0](two) as TypedProcessForm;
    expect(moved.inputs.map((r) => r.origin)).toEqual([1, 0]);
    // the parent applies the change: the draft comes back reordered, and focus follows the row
    await render({ draft: moved, onChange });
    expect(document.activeElement).toBe(nameAt(1));
    expect(nameAt(1)?.value).toBe("name");
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toBe(
      "Moved input name to position 2 of 2",
    );
    // a text area keeps Alt+Arrow for itself
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    onChange.mockClear();
    await press(area, "ArrowDown");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("F-711 step 6: a drop moves a row with one onChange", async () => {
    const onChange = vi.fn();
    const two: TypedProcessForm = {
      ...form,
      inputs: [
        ...form.inputs.slice(0, 1),
        {
          origin: 1,
          kind: "named",
          name: "sample",
          type: "Path",
          nullable: false,
          description: "",
        },
      ],
    };
    await render({ draft: two, onChange });
    const inputs = [...host.querySelectorAll("section")].find(
      (x) => x.querySelector("h3")?.textContent === "Inputs",
    );
    const rows = [...(inputs?.querySelectorAll("li") ?? [])];
    expect(rows.length).toBe(2);
    const store = new Map<string, string>();
    const dataTransfer = {
      get types() {
        return [...store.keys()];
      },
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? "",
      setDragImage: () => undefined,
      effectAllowed: "",
      dropEffect: "",
    };
    const fire = (el: Element | null | undefined, type: string) =>
      act(async () => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { dataTransfer });
        el?.dispatchEvent(event);
      });
    await fire(rows[0]?.querySelector(".grip"), "dragstart");
    const target = rows[1]?.querySelector('[role="group"]');
    await fire(target, "dragover");
    await fire(target, "drop");
    expect(onChange).toHaveBeenCalledTimes(1);
    const moved = onChange.mock.calls[0]?.[0](two) as TypedProcessForm;
    expect(moved.inputs.map((r) => r.origin)).toEqual([1, 0]);
    // no text Move buttons any more
    expect(
      [...host.querySelectorAll("button")].some((b) =>
        /^Move /.test(b.textContent ?? ""),
      ),
    ).toBe(false);
  });

  it("F-711 step 5: directive rows are form rows with a mono label, an inline error and ×", async () => {
    const onChange = vi.fn();
    await render({
      onChange,
      fields: [
        {
          field: { section: "directives", row: 0, part: "args" },
          message: "Not an expression.",
        },
      ],
    });
    const directives = [...host.querySelectorAll("section")].find(
      (x) => x.querySelector("h3")?.textContent === "Directives",
    ) as HTMLElement;
    const rows = [...directives.querySelectorAll(".form-row")];
    expect(rows.map((r) => r.querySelector("label code")?.textContent)).toEqual(
      ["cpus", "storeDir"],
    );
    const input = directives.querySelector(
      '[data-field="directives.0.args"]',
    ) as HTMLInputElement;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(rows[0]?.querySelector(".error")?.textContent).toBe(
      "Not an expression.",
    );
    expect(input.getAttribute("aria-describedby")).toBe(
      rows[0]?.querySelector(".error")?.id,
    );
    // the picker is closed until Add directive opens it, and picking closes it again
    expect(directives.querySelector('[role="combobox"]')).toBeNull();
    await act(async () =>
      (directives.querySelector(".popup-add") as HTMLElement).click(),
    );
    const picker = directives.querySelector(
      '[role="combobox"]',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(picker);
    await act(async () =>
      (directives.querySelector('[role="option"]') as HTMLElement).click(),
    );
    expect(directives.querySelector('[role="combobox"]')).toBeNull();
    const added = onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;
    expect(added.directives).toHaveLength(3);
    // × removes
    await act(async () =>
      (
        directives.querySelector('[aria-label="Remove cpus"]') as HTMLElement
      ).click(),
    );
    const removed = onChange.mock.calls.at(-1)?.[0](form) as TypedProcessForm;
    expect(removed.directives.map((d) => d.kind === "named" && d.name)).toEqual(
      ["storeDir"],
    );
  });

  it("F-711 step 5 UX-41: a label directive's value is an editable combobox of the project's labels", async () => {
    const onChange = vi.fn();
    await render({
      onChange,
      choices: { ...choices, labels: ["process_high", "process_low"] },
      draft: {
        ...form,
        directives: [
          {
            origin: 0,
            kind: "named",
            name: "label",
            mode: "string",
            args: "process_",
            deprecated: false,
            known: true,
          },
        ],
      },
    });
    const input = host.querySelector(
      '[data-field="directives.0.args"]',
    ) as HTMLInputElement;
    expect(input.getAttribute("role")).toBe("combobox");
    await act(async () => input.focus());
    await act(async () =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    const options = [...host.querySelectorAll('[role="option"]')].map(
      (o) => o.textContent,
    );
    expect(options).toEqual(["process_high", "process_low", "process_"]);
  });
});
