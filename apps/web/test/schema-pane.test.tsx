// @vitest-environment jsdom
import type {
  Diagnostic,
  SchemaForm,
  SchemaParamRow,
  SchemaView,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INVALID_JSON_BANNER,
  SchemaEditorView,
} from "../src/schema/schema-editor";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const row = (name: string, over: Partial<SchemaParamRow> = {}) =>
  ({
    origin: name,
    name,
    type: "string",
    default: null,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: "",
    required: false,
    hidden: false,
    editable: true,
    ...over,
  }) satisfies SchemaParamRow;
const form: SchemaForm = {
  groups: [
    {
      origin: "io",
      key: "io",
      title: "Input and output",
      description: "Where things go",
      params: [
        row("input", {
          required: true,
          format: "file-path",
          description: "In",
        }),
        row("greeting", { default: "Hello", helpText: "Said first" }),
        row("count", { type: "integer", default: 2, enum: [1, 2] }),
      ],
    },
    {
      origin: "opts",
      key: "opts",
      title: "Options",
      description: "",
      params: [],
    },
  ],
  ungrouped: [row("loose")],
};
const times = row("times", { origin: null, type: "integer", default: 2 });
const viewOf = (over: Partial<SchemaView> = {}): SchemaView => ({
  status: "ok",
  draft: "2020-12",
  form,
  offers: [],
  diagnostics: [],
  ranges: {},
  mode: "params",
  rows: null,
  link: null,
  samplesheets: {},
  ...over,
});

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

function show(
  view: SchemaView,
  over: Partial<Parameters<typeof SchemaEditorView>[0]> = {},
) {
  const apply = vi.fn();
  const addOffer = vi.fn();
  const onSelect = vi.fn();
  const onToggle = vi.fn();
  act(() =>
    root.render(
      <SchemaEditorView
        view={view}
        selected={null}
        expanded={[]}
        edit={{ apply, addOffer }}
        onSelect={onSelect}
        onToggle={onToggle}
        {...over}
      />,
    ),
  );
  return { apply, addOffer, onSelect, onToggle };
}
const q = <T extends Element = HTMLElement>(sel: string) =>
  host.querySelector(sel) as T;
const field = (label: string, within: ParentNode = host) =>
  [...within.querySelectorAll("label")].find((l) =>
    l.textContent?.trim().startsWith(label),
  )?.control as HTMLInputElement & HTMLSelectElement;
const type = (el: HTMLInputElement | HTMLTextAreaElement, text: string) =>
  act(() => {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const blur = (el: HTMLElement) =>
  act(() => {
    el.focus();
    el.blur();
  });
const click = (el: Element) =>
  act(() => {
    (el as HTMLElement).click();
  });
const choose = (el: HTMLSelectElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value",
    )?.set?.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
const lastForm = (apply: ReturnType<typeof vi.fn>): SchemaForm =>
  apply.mock.calls.at(-1)?.[0] as SchemaForm;

describe("F-602 schema form", () => {
  it("FI-10: renders groups, rows with type and tags, and the ungrouped card", () => {
    show(viewOf());
    expect(
      [...host.querySelectorAll(".schema-group")].map((g) =>
        g.getAttribute("aria-label"),
      ),
    ).toEqual(["Input and output", "Options", "Ungrouped parameters"]);
    expect(
      [...host.querySelectorAll("[data-param]")].map((r) =>
        r.getAttribute("data-param"),
      ),
    ).toEqual(["input", "greeting", "count", "loose"]);
    expect(q('[data-param="input"]').textContent).toContain("required");
    expect(q('[data-param="count"] .schema-row-type').textContent).toBe(
      "integer",
    );
  });

  it("FI-10: an open editor shows every field and each commits one whole form", () => {
    const { apply } = show(viewOf(), {
      expanded: ["greeting"],
      selected: "greeting",
    });
    const editor = q('[aria-label="Edit greeting"]');
    for (const label of [
      "Name",
      "Type",
      "Default",
      "Description",
      "Help text",
      "Allowed values",
      "Pattern",
      "Format",
      "Required",
      "Hidden",
    ])
      expect(field(label, editor), label).toBeTruthy();
    const edit = (label: string, text: string) => {
      const el = field(label, editor);
      type(el, text);
      blur(el);
      return lastForm(apply).groups[0]?.params[1] as SchemaParamRow;
    };
    expect(edit("Name", "salutation").name).toBe("salutation");
    expect(edit("Name", "salutation").origin).toBe("greeting");
    expect(edit("Default", "Hi").default).toBe("Hi");
    expect(edit("Description", "A greeting").description).toBe("A greeting");
    expect(edit("Help text", "More").helpText).toBe("More");
    expect(edit("Allowed values", "Hi\nHello").enum).toEqual(["Hi", "Hello"]);
    expect(edit("Pattern", "^H").pattern).toBe("^H");
    choose(field("Format", editor), "path");
    expect(lastForm(apply).groups[0]?.params[1]?.format).toBe("path");
    choose(field("Type", editor), "integer");
    // "Hello" isn't an integer, so the default is dropped with the type change
    expect(lastForm(apply).groups[0]?.params[1]).toMatchObject({
      type: "integer",
      default: null,
    });
    click(field("Required", editor));
    expect(lastForm(apply).groups[0]?.params[1]?.required).toBe(true);
    click(field("Hidden", editor));
    expect(lastForm(apply).groups[0]?.params[1]?.hidden).toBe(true);
    // the commit sends the form, not a patch: other rows ride along unchanged
    expect(lastForm(apply).groups[0]?.params).toHaveLength(3);
    expect(lastForm(apply).ungrouped).toEqual(form.ungrouped);
  });

  it("FI-10: bad text isn't committed and says why; Remove drops the row", () => {
    const { apply } = show(viewOf(), { expanded: ["count"] });
    const editor = q('[aria-label="Edit count"]');
    const dflt = field("Default", editor);
    type(dflt, "2.5");
    blur(dflt);
    expect(apply).not.toHaveBeenCalled();
    expect(editor.querySelector('[role="alert"]')?.textContent).toContain(
      "whole number",
    );
    const name = field("Name", editor);
    type(name, "greeting");
    blur(name);
    expect(apply).not.toHaveBeenCalled();
    expect(editor.textContent).toContain("greeting is already in the schema");
    click(
      [...editor.querySelectorAll("button")].find(
        (b) => b.textContent === "Remove count",
      ) as HTMLElement,
    );
    expect(lastForm(apply).groups[0]?.params.map((p) => p.name)).toEqual([
      "input",
      "greeting",
    ]);
  });

  it("FI-10: a boolean's default is a select with No default; a row the form can't edit is read-only with a note", () => {
    const f: SchemaForm = {
      groups: [],
      ungrouped: [
        row("flag", { type: "boolean", default: true }),
        row("odd", { editable: false }),
      ],
    };
    const { apply } = show(viewOf({ form: f }), { expanded: ["flag", "odd"] });
    const dflt = field("Default", q('[aria-label="Edit flag"]'));
    expect(dflt.tagName).toBe("SELECT");
    choose(dflt, "");
    expect(lastForm(apply).ungrouped[0]?.default).toBeNull();
    const odd = q('[aria-label="Edit odd"]');
    expect(odd.textContent).toContain("can't edit");
    expect(field("Name", odd).disabled).toBe(true);
  });

  it("FI-10: groups are added, renamed, described and removed only when empty", () => {
    const { apply } = show(viewOf());
    const title = q<HTMLInputElement>('[aria-label="New group title"]');
    type(title, "Reference data");
    act(() =>
      q("form.schema-toolbar").dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    expect(lastForm(apply).groups.at(-1)).toMatchObject({
      origin: null,
      key: "reference_data",
      title: "Reference data",
    });
    const opts = q('[data-group="opts"]');
    const rename = field("Group title", opts);
    type(rename, "More options");
    blur(rename);
    expect(lastForm(apply).groups[1]).toMatchObject({
      key: "opts",
      title: "More options",
    });
    const removes = [...host.querySelectorAll("button")].filter(
      (b) => b.textContent === "Remove group",
    );
    expect(removes.map((b) => b.disabled)).toEqual([true, false]);
    click(removes[1] as HTMLElement);
    expect(lastForm(apply).groups.map((g) => g.key)).toEqual(["io"]);
  });

  it("FI-10: Add parameter puts a new row at the end of the group, and refuses a name in use", () => {
    const { apply, onSelect } = show(viewOf());
    const group = q('[data-group="opts"]');
    const input = group.querySelector(
      '[aria-label="New parameter name"]',
    ) as HTMLInputElement;
    const submit = () =>
      act(() =>
        group
          .querySelector("form")
          ?.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          ),
      );
    type(input, "input");
    submit();
    expect(apply).not.toHaveBeenCalled();
    expect(group.textContent).toContain("input is already in the schema");
    type(input, "threads");
    submit();
    expect(lastForm(apply).groups[1]?.params[0]).toMatchObject({
      origin: null,
      name: "threads",
      type: "string",
    });
    expect(onSelect).toHaveBeenCalledWith("threads");
  });

  it("F-602 step 1 FI-11: offers sit under Not in the schema, and Add sends the chosen group", () => {
    const { addOffer } = show(
      viewOf({ offers: [{ name: "times", entry: times, range }] }),
    );
    const offers = q('[aria-label="Not in the schema"]');
    expect(offers.textContent).toContain("times");
    expect((offers.querySelector("select") as HTMLSelectElement).value).toBe(
      "io",
    );
    choose(offers.querySelector("select") as HTMLSelectElement, "opts");
    click(
      offers.querySelector(
        '[aria-label="Add times to the schema"]',
      ) as HTMLElement,
    );
    expect(addOffer).toHaveBeenCalledWith("times", "opts");
  });

  it("FI-11 FI-12: badges show the schema file's diagnostics inside a row's entry range", () => {
    const d = (code: string, start: number, message: string): Diagnostic => ({
      path: "nextflow_schema.json",
      range: { ...range, start, end: start + 2 },
      severity: "warning",
      message,
      code,
    });
    show(
      viewOf({
        ranges: {
          greeting: { ...range, start: 10, end: 50 },
          count: { ...range, start: 60, end: 90 },
        },
        diagnostics: [
          d("schema-extra-param", 12, "no param"),
          d("schema-default", 70, "default is wrong"),
          d("schema-draft", 0, "elsewhere"),
        ],
      }),
    );
    const badges = (name: string) =>
      [...host.querySelectorAll(`[data-param="${name}"] .schema-badge`)].map(
        (b) => [b.textContent, b.getAttribute("title")],
      );
    expect(badges("greeting")).toEqual([
      ["Not in the params block", "no param"],
    ]);
    expect(badges("count")).toEqual([
      ["Default doesn't fit", "default is wrong"],
    ]);
    expect(badges("input")).toEqual([]);
  });

  it("FI-12: invalid JSON shows the banner and no form", () => {
    show(viewOf({ status: "invalid-json", form: null }));
    expect(q('[role="note"]').textContent).toBe(INVALID_JSON_BANNER);
    expect(host.querySelector(".schema-group")).toBeNull();
  });

  it("FI-10: without edit handlers every field is read-only and no Move button shows", () => {
    show(viewOf(), { edit: undefined, expanded: ["greeting"] });
    expect(host.querySelector(".schema-moves")).toBeNull();
    expect(field("Description").disabled).toBe(true);
  });

  it("FI-10 UX-70: Move up, Move down and Move to group work from the keyboard buttons", () => {
    const { apply, onSelect, onToggle } = show(viewOf());
    const names = (i: number) =>
      lastForm(apply).groups[i]?.params.map((p) => p.name);
    const up = (n: string) =>
      q<HTMLButtonElement>(`[aria-label="Move ${n} up"]`);
    const down = (n: string) =>
      q<HTMLButtonElement>(`[aria-label="Move ${n} down"]`);
    expect(up("input").disabled).toBe(true);
    expect(down("count").disabled).toBe(true);
    click(down("input"));
    expect(names(0)).toEqual(["greeting", "input", "count"]);
    click(up("count"));
    expect(names(0)).toEqual(["input", "count", "greeting"]);
    choose(
      q<HTMLSelectElement>('[aria-label="Move greeting to group"]'),
      "opts",
    );
    expect(names(0)).toEqual(["input", "count"]);
    expect(names(1)).toEqual(["greeting"]);
    choose(q<HTMLSelectElement>('[aria-label="Move input to group"]'), "");
    expect(lastForm(apply).ungrouped.map((p) => p.name)).toEqual([
      "loose",
      "input",
    ]);
    // groups move too
    click(q('[aria-label="Move group Input and output down"]'));
    expect(lastForm(apply).groups.map((g) => g.key)).toEqual(["opts", "io"]);
    // the name button opens the row: select when closed, toggle when open
    click(q('[data-param="loose"] .schema-row-toggle'));
    expect(onSelect).toHaveBeenCalledWith("loose");
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("F-312: a focus request puts the cursor in the description and is cleared", () => {
    const onFocused = vi.fn();
    show(viewOf(), {
      expanded: ["greeting"],
      focus: { name: "greeting", field: "description" },
      onFocused,
    });
    expect(document.activeElement).toBe(
      field("Description", q('[aria-label="Edit greeting"]')),
    );
    expect(onFocused).toHaveBeenCalled();
  });
});
