// @vitest-environment jsdom
import type {
  FieldProblem,
  FormChoices,
  WorkflowForm,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigureForm } from "../src/popup/configure-form";
import { draftProblems } from "../src/popup/popup-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const form: WorkflowForm = {
  kind: "workflow",
  name: "ALIGN",
  description: "Aligns reads.",
  docKept: [],
  typed: true,
  takes: [
    { origin: 0, name: "reads", type: "Channel<String>", description: "Reads" },
    { origin: 1, name: "index", type: "Channel<String>", description: "" },
  ],
  emits: [
    {
      origin: 0,
      kind: "named",
      name: "bam",
      type: "Channel<String>",
      value: "sorted",
      description: "The alignments",
    },
    { origin: 1, kind: "code", text: "sorted.first()" },
  ],
};
const choices: FormChoices = { directives: [], stage: [], types: [] };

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
const last = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.at(-1)?.[0] as (draft: WorkflowForm) => WorkflowForm;
const field = (name: string) =>
  host.querySelector(`[data-field="${name}"]`) as HTMLInputElement | null;

describe("F-316 workflow form", () => {
  it("F-316 UX-46: a row per take and emit with name, type (typed only) and description; the emit value is read-only", async () => {
    await render();
    expect(
      [...host.querySelectorAll(".form-row > label")].map((l) => l.textContent),
    ).toEqual(["Name", "Description"]);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Takes",
      "Emits",
    ]);
    for (const name of [
      "takes.0.name",
      "takes.0.type",
      "takes.0.description",
      "takes.1.description",
      "emits.0.name",
      "emits.0.type",
      "emits.0.description",
    ])
      expect(field(name), name).not.toBeNull();
    expect(field("takes.0.description")?.value).toBe("Reads");
    // the value is shown, not an input
    expect(field("emits.0.value")?.tagName).toBe("CODE");
    expect(field("emits.0.value")?.textContent).toBe("sorted");
    // a row the form can't model is shown as written
    expect(host.textContent).toContain("sorted.first()");
  });

  it("F-316 LA-10: a legacy workflow's rows have no type field", async () => {
    await render({
      draft: {
        ...form,
        typed: false,
        takes: [{ origin: 0, name: "reads", type: "", description: "" }],
        emits: [],
      },
    });
    expect(field("takes.0.name")).not.toBeNull();
    expect(field("takes.0.type")).toBeNull();
  });

  it("F-316 UX-51: editing, adding and removing rows report draft changes", async () => {
    const onChange = vi.fn();
    await render({ onChange });
    const button = (label: string) =>
      [...host.querySelectorAll("button")].find(
        (b) =>
          b.textContent === label || b.getAttribute("aria-label") === label,
      ) as HTMLButtonElement;
    await act(async () => button("Remove index").click());
    expect(
      (last(onChange)(form) as WorkflowForm).takes.map((t) => t.name),
    ).toEqual(["reads"]);
    await act(async () => button("Add emit").click());
    const added = last(onChange)(form) as WorkflowForm;
    expect(added.emits).toHaveLength(3);
    expect(added.emits[2]).toMatchObject({
      origin: null,
      kind: "named",
      value: null,
    });
    await act(async () =>
      field("takes.0.name")?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(
      (last(onChange)(form) as WorkflowForm).takes.map((t) => t.name),
    ).toEqual(["index", "reads"]);
  });

  it("F-316 UX-44: field problems mark their inputs and the page finds bad names itself", async () => {
    const fields: FieldProblem[] = [
      {
        field: { section: "takes", row: 1, part: "name" },
        message: "Bad name.",
      },
    ];
    await render({ fields });
    expect(document.activeElement).toBe(field("takes.1.name"));
    expect(field("takes.1.name")?.getAttribute("aria-invalid")).toBe("true");
    const problems = draftProblems({
      ...form,
      takes: [
        ...form.takes,
        { origin: null, name: "reads", type: "", description: "" },
      ],
    });
    expect(problems.map((p) => p.field)).toEqual([
      { section: "takes", row: 2, part: "name" },
      { section: "takes", row: 2, part: "type" },
    ]);
  });

  it("F-316 UX-44 UX-51: a refusal about a whole section marks and focuses its section and shows the message", async () => {
    await render({
      fields: [
        {
          field: { section: "takes", row: null, part: null },
          message: "index is still used in ALIGN. Disconnect its uses first.",
        },
      ],
    });
    const section = host.querySelector('section[data-field="takes"]');
    expect(section).not.toBeNull();
    expect(section?.getAttribute("tabindex")).toBe("-1");
    expect(section?.getAttribute("data-invalid")).toBe("true");
    expect(document.activeElement).toBe(section);
    expect(section?.textContent).toContain("index is still used in ALIGN");
  });

  it("F-316 UX-46: the emit value has an accessible name and its note is tied to it", async () => {
    await render();
    const group = host
      .querySelector('[data-field="emits.0.value"]')
      ?.closest("fieldset") as HTMLElement;
    const name = group.querySelector("legend");
    expect(name?.textContent).toBe("Value of emit bam");
    expect(name?.getAttribute("aria-hidden")).toBeNull();
    const note = document.getElementById(
      group.getAttribute("aria-describedby") ?? "",
    );
    expect(note?.textContent).toBe("Connect it on the canvas.");
    // row fields carry the row's name
    expect(field("takes.0.description")?.getAttribute("aria-label")).toBe(
      "Description of take reads",
    );
  });
});
