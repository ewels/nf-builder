// @vitest-environment jsdom
import type {
  Diagnostic,
  SamplesheetColumn,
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
import { columnsOfForm } from "../src/schema/schema-ops";
import { pickOption } from "./ui-helpers";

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
  usedBy: [],
  meta: {},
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
        path={
          view.mode === "rows"
            ? "assets/schema_input.json"
            : "nextflow_schema.json"
        }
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
const choose = (el: HTMLElement, value: string) => pickOption(el, value);
/** Opens a More menu by its button's name and returns the menu items by label. */
const openMenu = (label: string) => {
  click(q(`[aria-label="${label}"]`));
  const menu = document.querySelector('[role="menu"]') as HTMLElement;
  const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  return {
    labels: items.map((i) => i.querySelector("span")?.textContent),
    item: (name: string) =>
      items.find(
        (i) => i.querySelector("span")?.textContent === name,
      ) as HTMLElement,
  };
};
/** Chooses a More menu item: open the menu of `button`, click `name`. */
const pick = (button: string, name: string) =>
  click(openMenu(button).item(name));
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

  it("FI-10 UX-70: bad text isn't committed and says why; Remove in the More menu drops the row", () => {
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
    pick("More for count", "Remove");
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
    expect(dflt.getAttribute("role")).toBe("combobox");
    choose(dflt, "");
    expect(lastForm(apply).ungrouped[0]?.default).toBeNull();
    const odd = q('[aria-label="Edit odd"]');
    expect(odd.textContent).toContain("can't edit");
    expect(field("Name", odd).disabled).toBe(true);
  });

  it("FI-10: groups are added, renamed, described and removed only when empty", () => {
    const { apply } = show(viewOf());
    click(q("[data-add-group]"));
    const title = q<HTMLInputElement>('[aria-label="New group title"]');
    expect(document.activeElement).toBe(title);
    type(title, "Reference data");
    act(() =>
      q("form.schema-add-group").dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    expect(lastForm(apply).groups.at(-1)).toMatchObject({
      origin: null,
      key: "reference_data",
      title: "Reference data",
    });
    const opts = q('[data-group="opts"]');
    click(q('[aria-label="Edit group Options"]'));
    const rename = q<HTMLInputElement>('[aria-label="Group title"]');
    type(rename, "More options");
    blur(rename);
    expect(lastForm(apply).groups[1]).toMatchObject({
      key: "opts",
      title: "More options",
    });
    const describe = q<HTMLInputElement>('[aria-label="Group description"]');
    type(describe, "Fine tuning");
    blur(describe);
    expect(lastForm(apply).groups[1]?.description).toBe("Fine tuning");
    expect(opts).toBeTruthy();
    const full = openMenu("More for group Input and output");
    expect(full.item("Remove group").getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect(full.item("Remove group").textContent).toContain(
      "Move or remove its parameters first.",
    );
    click(full.item("Remove group"));
    expect(apply).toHaveBeenCalledTimes(3);
  });

  it("F-715 step 1 FI-10: an empty group is removed from its More menu", () => {
    const { apply } = show(viewOf());
    pick("More for group Options", "Remove group");
    expect(lastForm(apply).groups.map((g) => g.key)).toEqual(["io"]);
  });

  it("FI-10: Add parameter puts a new row at the end of the group, and refuses a name in use", () => {
    const { apply, onSelect } = show(viewOf());
    const group = q('[data-group="opts"]');
    click(group.querySelector(".btn-add") as HTMLElement);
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
    const group = offers.querySelector('[role="combobox"]') as HTMLElement;
    expect(group.getAttribute("data-value")).toBe("io");
    choose(group, "opts");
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

  it("FI-10: without edit handlers every field is read-only and no More button shows", () => {
    show(viewOf(), { edit: undefined, expanded: ["greeting"] });
    expect(host.querySelector('[aria-haspopup="menu"]')).toBeNull();
    expect(field("Description").disabled).toBe(true);
  });

  it("FI-10 UX-70: Move up, Move down and Move to group work from the More menu", () => {
    const { apply, onSelect, onToggle } = show(viewOf());
    const names = (i: number) =>
      lastForm(apply).groups[i]?.params.map((p) => p.name);
    const first = openMenu("More for input");
    expect(first.item("Move up").getAttribute("aria-disabled")).toBe("true");
    click(first.item("Move down"));
    expect(names(0)).toEqual(["greeting", "input", "count"]);
    expect(
      openMenu("More for count")
        .item("Move down")
        .getAttribute("aria-disabled"),
    ).toBe("true");
    pick("More for count", "Move up");
    expect(names(0)).toEqual(["input", "count", "greeting"]);
    pick("More for greeting", "Move to Options");
    expect(names(0)).toEqual(["input", "count"]);
    expect(names(1)).toEqual(["greeting"]);
    pick("More for input", "Move to Ungrouped parameters");
    expect(lastForm(apply).ungrouped.map((p) => p.name)).toEqual([
      "loose",
      "input",
    ]);
    // groups move too
    pick("More for group Input and output", "Move down");
    expect(lastForm(apply).groups.map((g) => g.key)).toEqual(["opts", "io"]);
    // the chevron opens the row: select when closed, toggle when open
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

describe("F-715 schema builder rows and groups", () => {
  it("F-715 step 1 FI-10 ADR-0103: group heads show title and description as text with grip, Edit group and More; Edit opens Title and Description fields", () => {
    show(viewOf());
    const head = q('[data-group="io"] .schema-group-head');
    expect(head.querySelector("input")).toBeNull();
    expect(head.querySelector("h3")?.textContent).toBe("Input and output");
    expect(head.querySelector(".hint")?.textContent).toBe("Where things go");
    expect(head.querySelector("[data-group-handle] svg")).not.toBeNull();
    expect(
      head.querySelector('[aria-label="Edit group Input and output"]'),
    ).not.toBeNull();
    expect(
      head.querySelector('[aria-label="More for group Input and output"]'),
    ).not.toBeNull();
    expect(q('[data-group="io"] .schema-group-edit')).toBeNull();
    click(q('[aria-label="Edit group Input and output"]'));
    const panel = q('[data-group="io"] .schema-group-edit');
    expect(
      [...panel.querySelectorAll("label")].map((l) => l.textContent),
    ).toEqual(["Title", "Description"]);
    expect(
      q('[aria-label="Edit group Input and output"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
  });

  it("F-715 step 1 FI-10: a parameter row has grip, chevron, mono name with * and a visually hidden (required), type badge, description, default and More, in that order", () => {
    show(viewOf());
    const head = q('[data-param="input"] .schema-row-head');
    expect(
      [...head.children].map((c) =>
        c.matches("[data-handle]")
          ? "grip"
          : c.querySelector(".schema-row-toggle") !== null
            ? "chevron"
            : c.matches(".schema-row-name")
              ? "name"
              : c.matches(".schema-row-kind")
                ? "type"
                : c.matches(".schema-row-desc")
                  ? "description"
                  : c.matches(".schema-row-default")
                    ? "default"
                    : c.querySelector('[aria-haspopup="menu"]') !== null
                      ? "more"
                      : "?",
      ),
    ).toEqual([
      "grip",
      "chevron",
      "name",
      "type",
      "description",
      "default",
      "more",
    ]);
    const name = head.querySelector(".schema-row-name") as HTMLElement;
    expect(name.classList.contains("mono")).toBe(true);
    expect(name.querySelector(".req")?.textContent).toBe("*");
    expect(name.querySelector(".req")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(name.querySelector(".visually-hidden")?.textContent).toBe(
      " (required)",
    );
    expect(head.querySelector(".badge")?.textContent).toBe("string");
    expect(head.querySelector(".schema-row-desc")?.textContent).toBe("In");
    expect(q('[data-param="greeting"] .schema-row-default').textContent).toBe(
      "Hello",
    );
    expect(q('[data-param="greeting"] .schema-row-name .req')).toBeNull();
    expect(
      head
        .querySelector('[aria-label="Details of input"]')
        ?.getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("F-715 step 1 FI-10 UX-70 ADR-0103: the param More menu moves up, down and to each other group, and removes; ends and a non-empty group's Remove are disabled with a reason", () => {
    show(viewOf());
    const menu = openMenu("More for greeting");
    expect(menu.labels).toEqual([
      "Move up",
      "Move down",
      "Move to Options",
      "Move to Ungrouped parameters",
      "Remove",
    ]);
    expect(menu.item("Move up").getAttribute("aria-disabled")).toBeNull();
    act(() => {
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    const top = openMenu("More for input");
    expect(top.item("Move up").getAttribute("aria-disabled")).toBe("true");
    expect(top.item("Move up").textContent).toContain("Already first");
    act(() => {
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    const groupMenu = openMenu("More for group Input and output");
    expect(groupMenu.labels).toEqual(["Move up", "Move down", "Remove group"]);
    expect(groupMenu.item("Remove group").textContent).toContain(
      "Move or remove its parameters first.",
    );
  });

  it("F-715 step 1 FI-10: Add parameter and Add group open an inline name field; Enter adds, Escape closes and returns focus, a taken name says why", () => {
    const { apply } = show(viewOf());
    const group = q('[data-group="opts"]');
    const add = group.querySelector(".btn-add") as HTMLButtonElement;
    expect(add.textContent).toBe("Add parameter");
    expect(add.querySelector("svg")).not.toBeNull();
    click(add);
    const input = group.querySelector(
      '[aria-label="New parameter name"]',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(group.querySelector('[aria-label="New parameter name"]')).toBeNull();
    expect(document.activeElement).toBe(group.querySelector(".btn-add"));
    click(group.querySelector(".btn-add") as HTMLElement);
    const again = group.querySelector(
      '[aria-label="New parameter name"]',
    ) as HTMLInputElement;
    type(again, "greeting");
    act(() =>
      group
        .querySelector("form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(group.querySelector('[role="alert"]')?.textContent).toContain(
      "already in the schema",
    );
    expect(apply).not.toHaveBeenCalled();
    // Add group: Escape returns focus to the button
    click(q("[data-add-group]"));
    const title = q<HTMLInputElement>('[aria-label="New group title"]');
    act(() => {
      title.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(document.activeElement).toBe(q("[data-add-group]"));
  });

  it("F-715 step 1 FI-13: the Parameters / Samplesheet rows control opens the other file and disables a missing target", () => {
    const onOpenSheet = vi.fn();
    show(viewOf({ samplesheets: { input: "assets/schema_input.json" } }), {
      onOpenSheet,
    });
    const radios = [
      ...host.querySelectorAll('[role="radio"]'),
    ] as HTMLButtonElement[];
    expect(
      radios.map((r) => [r.textContent, r.getAttribute("aria-checked")]),
    ).toEqual([
      ["Parameters", "true"],
      ["Samplesheet rows", "false"],
    ]);
    const group = q('[role="radiogroup"][aria-label="Schema"]');
    expect(
      document.getElementById(group.getAttribute("aria-describedby") ?? "")
        ?.textContent,
    ).toBe("Opens the other schema file");
    click(radios[1] as HTMLElement);
    expect(onOpenSheet).toHaveBeenCalledWith("assets/schema_input.json");
    show(viewOf(), { onOpenSheet });
    const none = [
      ...host.querySelectorAll('[role="radio"]'),
    ] as HTMLButtonElement[];
    expect(none.map((r) => r.disabled)).toEqual([false, true]);
  });

  it("F-715 step 2 FI-10: the expanded row is form rows Name, Type, Format, Default, Description, Help text, Allowed values, Pattern with its hint, Schema with Edit samplesheet, and Flags with Required and Hidden in one row", () => {
    show(viewOf({ samplesheets: { input: "assets/schema_input.json" } }), {
      expanded: ["input"],
    });
    const editor = q('[aria-label="Edit input"]');
    const rows = [...editor.querySelectorAll(".form-row")];
    expect(
      rows.map((r) => r.querySelector("label, .label")?.textContent),
    ).toEqual([
      "Name",
      "Type",
      "Format",
      "Default",
      "Description",
      "Help text",
      "Allowed values",
      "Pattern",
      "Schema",
      "Flags",
    ]);
    expect(rows[7]?.querySelector(".help")?.textContent).toBe(
      "A JSON Schema 2020-12 regular expression.",
    );
    expect(rows[8]?.querySelector("button")?.textContent).toBe(
      "Edit samplesheet",
    );
    const flags = rows[9] as HTMLElement;
    expect(
      [...flags.querySelectorAll("label")].map((l) => l.textContent),
    ).toEqual(["Required", "Hidden"]);
    expect(editor.querySelector(".schema-remove")).toBeNull();
  });
});

describe("F-715 step 1 More menu styling", () => {
  it("F-715 step 1 UX-70 ADR-0103: the param menu groups moves, move to and remove with separators, and Remove is a danger item with an icon, last", () => {
    show(viewOf());
    click(q('[aria-label="More for greeting"]'));
    const menu = document.querySelector('[role="menu"]') as HTMLElement;
    expect(menu.querySelectorAll("hr.context-menu-separator")).toHaveLength(2);
    const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const last = items.at(-1) as HTMLElement;
    expect(last.classList.contains("is-danger")).toBe(true);
    expect(last.querySelector("svg")).not.toBeNull();
    expect(items.filter((i) => i.classList.contains("is-danger"))).toHaveLength(
      1,
    );
  });
});

describe("F-603 samplesheet schema rows mode", () => {
  const column = (name: string, over: Partial<SamplesheetColumn> = {}) =>
    ({
      ...row(name),
      exists: false,
      errorMessage: "",
      ...over,
    }) satisfies SamplesheetColumn;
  const rowsView = (over: Partial<SchemaView> = {}): SchemaView => ({
    status: "ok",
    draft: "2020-12",
    form: null,
    offers: [],
    diagnostics: [],
    ranges: {},
    mode: "rows",
    rows: {
      columns: [
        column("id", { required: true }),
        column("fastq_1", { format: "file-path", exists: true }),
      ],
    },
    link: { param: "input", record: "Sample", recordPath: "main.nf" },
    samplesheets: {},
    usedBy: [],
    meta: {},
    ...over,
  });
  const lastColumns = (apply: ReturnType<typeof vi.fn>): SamplesheetColumn[] =>
    columnsOfForm(lastForm(apply)).columns as SamplesheetColumn[];

  it("FI-13: renders one Columns card with the rows, and the matching record on the header line", () => {
    show(rowsView());
    expect(
      [...host.querySelectorAll(".schema-group")].map((g) =>
        g.getAttribute("aria-label"),
      ),
    ).toEqual(["Columns"]);
    expect(
      [...host.querySelectorAll("[data-param]")].map((r) =>
        r.getAttribute("data-param"),
      ),
    ).toEqual(["id", "fastq_1"]);
    expect(q(".schema-link").textContent).toBe(
      "Matches record Sample (main.nf) through params.input",
    );
    expect(host.querySelector('[aria-label="New group title"]')).toBeNull();
    expect(host.querySelector("[data-add-group]")).toBeNull();
    show(rowsView({ link: null }));
    expect(q(".schema-link").textContent).toBe(
      "No record type matches this samplesheet schema.",
    );
  });

  it("F-715 step 3 FI-13: rows mode is a table with Column, Type, Format, Meta, Required; Format shows the enum when set; Required reads Yes or No; Add column sits under it; a column's chevron opens its editor in the next row", () => {
    const { onSelect } = show(
      rowsView({
        rows: {
          columns: [
            column("id", { required: true }),
            column("strand", { enum: ["forward", "reverse"] }),
            column("fastq_1", { format: "file-path", exists: true }),
          ],
        },
        meta: { id: ["id", "lane"] },
      }),
      { expanded: ["strand"] },
    );
    const table = q("table.schema-columns");
    expect(
      [...table.querySelectorAll("thead th")].map((h) => h.textContent),
    ).toEqual(["", "Column", "Type", "Format", "Meta", "Required", "Actions"]);
    const cells = (name: string) =>
      Object.fromEntries(
        [
          ...table.querySelectorAll(
            `[data-param="${name}"] > tr:first-child > td`,
          ),
        ].map((td) => [td.getAttribute("data-col"), td.textContent]),
      );
    expect(cells("id")).toMatchObject({
      name: "id",
      type: "string",
      format: "",
      meta: "meta.id, meta.lane",
      required: "Yes",
    });
    expect(cells("strand")).toMatchObject({
      format: "enum: forward, reverse",
      meta: "",
      required: "No",
    });
    expect(cells("fastq_1").format).toBe("file-path");
    expect(
      table.querySelector('[data-param="id"] [aria-haspopup="menu"]'),
    ).not.toBeNull();
    // the open column has its editor in the next row, spanning the table
    const rows = table.querySelectorAll('[data-param="strand"] > tr');
    expect(rows).toHaveLength(2);
    expect(rows[1]?.querySelector('[aria-label="Edit strand"]')).not.toBeNull();
    expect(rows[1]?.querySelector("td")?.getAttribute("colspan")).toBe("7");
    // Add column is under the table
    const add = q(".schema-group .btn-add");
    expect(add.textContent).toBe("Add column");
    expect(
      table.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    click(q('[data-param="id"] .schema-row-toggle'));
    expect(onSelect).toHaveBeenCalledWith("id");
    expect(host.querySelector('[role="grid"]')).toBeNull();
  });

  it("FI-13: an open column editor has File must exist and Error message, and no Hidden or Help text; each commits the whole columns", () => {
    const { apply } = show(rowsView(), {
      expanded: ["fastq_1"],
      selected: "fastq_1",
    });
    const editor = q('[aria-label="Edit fastq_1"]');
    expect(field("Hidden", editor)).toBeUndefined();
    expect(field("Help text", editor)).toBeUndefined();
    const exists = field("File must exist", editor);
    expect(exists.checked).toBe(true);
    click(exists);
    expect(lastColumns(apply).map((c) => [c.name, c.exists])).toEqual([
      ["id", false],
      ["fastq_1", false],
    ]);
    const message = field("Error message", editor);
    type(message, "Needs a file");
    blur(message);
    expect(lastColumns(apply)[1]?.errorMessage).toBe("Needs a file");
  });

  it("FI-13: Add column appends a column with no file check, and refuses a name that is already there", () => {
    const { apply, onSelect } = show(rowsView());
    click(q(".btn-add"));
    const input = q<HTMLInputElement>('[aria-label="New column name"]');
    type(input, "id");
    click(q('form.schema-add button[type="submit"]'));
    expect(apply).not.toHaveBeenCalled();
    expect(q('[role="alert"]').textContent).toContain("already a column");
    type(input, "strandedness");
    click(q('form.schema-add button[type="submit"]'));
    const added = lastColumns(apply).at(-1);
    expect(added).toMatchObject({
      name: "strandedness",
      origin: null,
      exists: false,
      errorMessage: "",
    });
    expect(onSelect).toHaveBeenCalledWith("strandedness");
  });

  it("FI-13: Not in the samplesheet schema offers the record's fields, and Add column hands the name over", () => {
    const { addOffer } = show(
      rowsView({
        offers: [
          {
            name: "lane",
            entry: column("lane", { origin: null, type: "integer" }),
            range,
          },
        ],
      }),
    );
    expect(q('[aria-label="Not in the samplesheet schema"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="Group for lane"]')).toBeNull();
    click(q('[aria-label="Add column lane to the samplesheet schema"]'));
    expect(addOffer).toHaveBeenCalledWith("lane", expect.anything());
  });

  it("FI-13: badges come from the diagnostics inside a column's range", () => {
    const d: Diagnostic = {
      path: "assets/schema_input.json",
      range: { ...range, start: 12, end: 16 },
      severity: "suggestion",
      message: "The column `fastq_1` isn't a field",
      code: "samplesheet-extra-column",
    };
    show(
      rowsView({
        ranges: {
          id: { ...range, start: 0, end: 10 },
          fastq_1: { ...range, start: 11, end: 40 },
        },
        diagnostics: [d],
      }),
    );
    expect(q('[data-param="fastq_1"] .schema-badge').textContent).toBe(
      "Not in the record",
    );
    expect(host.querySelector('[data-param="id"] .schema-badge')).toBeNull();
  });

  it("FI-13: the More menu reorders the columns, and has no group moves", () => {
    const { apply } = show(rowsView());
    const menu = openMenu("More for id");
    expect(menu.labels).toEqual(["Move up", "Move down", "Remove"]);
    expect(menu.item("Move up").getAttribute("aria-disabled")).toBe("true");
    click(menu.item("Move down"));
    expect(lastColumns(apply).map((c) => c.name)).toEqual(["fastq_1", "id"]);
  });

  it("FI-13: a samplesheet schema that isn't an array shows a banner and no rows", () => {
    show(rowsView({ status: "not-array", rows: null }));
    expect(q(".schema-banner").textContent).toContain(
      "isn't a samplesheet schema",
    );
    expect(host.querySelector("[data-param]")).toBeNull();
  });

  it("FI-13: in params mode a param that names a samplesheet schema shows it read-only with Edit samplesheet", () => {
    const onOpenSheet = vi.fn();
    show(viewOf({ samplesheets: { input: "assets/schema_input.json" } }), {
      onOpenSheet,
      expanded: ["input"],
    });
    const editor = q('[aria-label="Edit input"]');
    const schema = field("Schema", editor);
    expect(schema.value).toBe("assets/schema_input.json");
    expect(schema.readOnly).toBe(true);
    click(
      [...editor.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit samplesheet",
      ) as HTMLElement,
    );
    expect(onOpenSheet).toHaveBeenCalledWith("assets/schema_input.json");
  });

  it("FI-13: with no handlers the rows are read-only", () => {
    show(rowsView(), { edit: undefined, expanded: ["id"] });
    expect(host.querySelector('[aria-haspopup="menu"]')).toBeNull();
    expect(
      (q('[aria-label="Edit id"] input') as HTMLInputElement).disabled,
    ).toBe(true);
  });
});
