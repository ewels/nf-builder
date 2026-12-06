// @vitest-environment jsdom
import type {
  ChainForm,
  DeclarationForm,
  FactoryForm,
  FormChoices,
  FunctionForm,
  IncludeForm,
  OutputsForm,
  ParamsForm,
  RecordForm,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigureForm } from "../src/popup/configure-form";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const choices: FormChoices = {
  directives: [],
  stage: [],
  types: ["String", "Integer"],
  operators: ["map", "filter", "view"],
  factories: ["of", "fromPath"],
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

const render = (draft: DeclarationForm, props = {}) => {
  const onChange = vi.fn();
  act(() =>
    root.render(
      <ConfigureForm
        draft={draft}
        choices={choices}
        fields={[]}
        onChange={onChange}
        {...props}
      />,
    ),
  );
  return (apply: number): DeclarationForm => {
    const change = onChange.mock.calls[apply]?.[0] as
      | ((d: DeclarationForm) => DeclarationForm)
      | undefined;
    if (change === undefined) throw new Error(`no change ${apply}`);
    return change(draft);
  };
};
const field = (name: string) =>
  host.querySelector(`[data-field="${name}"]`) as HTMLInputElement | null;
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const click = (el: Element | null | undefined) =>
  act(() => el?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent === name || b.getAttribute("aria-label") === name,
  );

const params: ParamsForm = {
  kind: "params",
  params: [
    {
      origin: "greeting",
      name: "greeting",
      type: "String",
      mode: "string",
      value: "Hello",
    },
    {
      origin: "extra",
      name: "extra",
      type: "String?",
      mode: "expression",
      value: null,
    },
  ],
};

describe("F-305 params form", () => {
  it("F-305 UX-41 LA-26: a row per param with name, type and a default in Text mode; edits reach the draft; Add and Remove work", () => {
    const result = render(params);
    expect(field("params.0.name")?.value).toBe("greeting");
    expect(field("params.0.type")?.value).toBe("String");
    expect(field("params.0.value")?.value).toBe("Hello");
    expect(field("params.1.value")?.value).toBe("");
    type(field("params.0.name") as HTMLInputElement, "salutation");
    expect((result(0) as ParamsForm).params[0]?.name).toBe("salutation");
    type(field("params.0.value") as HTMLInputElement, "Hi");
    expect((result(1) as ParamsForm).params[0]).toMatchObject({
      mode: "string",
      value: "Hi",
    });
    click(button("Add param"));
    expect((result(2) as ParamsForm).params).toHaveLength(3);
    click(button("Remove extra"));
    expect((result(3) as ParamsForm).params.map((p) => p.name)).toEqual([
      "greeting",
    ]);
  });
});

const outputs: OutputsForm = {
  kind: "outputs",
  outputs: [
    {
      origin: "a_file",
      name: "a_file",
      type: "Channel<Path>",
      path: "a",
      custom: false,
      source: "shout",
    },
    {
      origin: "b_file",
      name: "b_file",
      type: "",
      path: "",
      custom: true,
      source: null,
    },
  ],
};

describe("F-305 outputs form", () => {
  it("F-305 UX-41 LA-26: a row per output with name, type and path; a custom body is kept; there is no Add; Remove works", () => {
    const result = render(outputs);
    expect(field("outputs.0.path")?.value).toBe("a");
    expect(field("outputs.1.path")).toBeNull();
    expect(host.textContent).toContain("Published from shout");
    expect(host.textContent).toContain("Nothing publishes it yet.");
    expect(button("Add output")).toBeUndefined();
    type(field("outputs.0.name") as HTMLInputElement, "z_file");
    expect((result(0) as OutputsForm).outputs[0]?.name).toBe("z_file");
    click(button("Remove a_file"));
    expect((result(1) as OutputsForm).outputs.map((o) => o.name)).toEqual([
      "b_file",
    ]);
  });
});

const chain: ChainForm = {
  kind: "chain",
  receiver: "names",
  steps: [
    {
      origin: 0,
      kind: "step",
      operator: "map",
      args: "",
      closure: "n -> n.toUpperCase()",
    },
    { origin: 1, kind: "code", text: ".foo { a; b } { c }" },
    { origin: 2, kind: "step", operator: "view", args: "", closure: null },
  ],
};

describe("F-305 chain form", () => {
  it("F-305 UX-41 LA-24: the receiver is read-only, each step has operator, arguments and a closure field; a step kept as code is shown as written", () => {
    const result = render(chain);
    expect(host.textContent).toContain("names");
    expect(field("steps.0.operator")?.value).toBe("map");
    expect(field("steps.0.closure")?.value).toBe("n -> n.toUpperCase()");
    expect(field("steps.1.operator")).toBeNull();
    expect(host.textContent).toContain(".foo { a; b } { c }");
    expect(field("steps.2.closure")).toBeNull();
    type(field("steps.0.closure") as unknown as HTMLTextAreaElement, "n -> n");
    expect((result(0) as ChainForm).steps[0]).toMatchObject({
      closure: "n -> n",
    });
    type(field("steps.0.operator") as HTMLInputElement, "filter");
    expect((result(1) as ChainForm).steps[0]).toMatchObject({
      operator: "filter",
    });
    click(button("Add closure to view"));
    expect((result(2) as ChainForm).steps[2]).toMatchObject({ closure: "" });
    click(button("Remove map"));
    expect((result(3) as ChainForm).steps).toHaveLength(2);
    click(button("Add operator"));
    expect((result(4) as ChainForm).steps.at(-1)).toMatchObject({
      origin: null,
      kind: "step",
    });
  });

  it("F-305: the operators come from the choices", async () => {
    render(chain);
    const input = host.querySelector(
      '[data-field="steps.0.operator"]',
    ) as HTMLInputElement;
    await act(async () => {
      input.value = "";
      input.click();
    });
    const options = [...host.querySelectorAll('[role="option"]')].map((o) =>
      o.getAttribute("data-value"),
    );
    expect(options).toEqual(expect.arrayContaining(["map", "filter", "view"]));
  });
});

const factory: FactoryForm = {
  kind: "factory",
  namespace: "channel",
  factory: "fromPath",
  args: [
    { origin: 0, name: "", mode: "string", value: "data/*.fq" },
    { origin: 1, name: "checkIfExists", mode: "expression", value: "true" },
  ],
};

describe("F-305 factory form", () => {
  it("F-305 UX-41 LA-25: the factory and its arguments, in Text or Expression mode; the namespace is read-only", () => {
    const result = render(factory);
    expect(host.textContent).toContain("Called on channel.");
    expect(field("factory")?.value).toBe("fromPath");
    expect(field("arguments.0.value")?.value).toBe("data/*.fq");
    expect(field("arguments.1.name")?.value).toBe("checkIfExists");
    type(field("factory") as HTMLInputElement, "of");
    expect((result(0) as FactoryForm).factory).toBe("of");
    type(field("arguments.0.value") as HTMLInputElement, "x/*.fq");
    expect((result(1) as FactoryForm).args[0]).toMatchObject({
      mode: "string",
      value: "x/*.fq",
    });
    click(button("Remove checkIfExists"));
    expect((result(2) as FactoryForm).args).toHaveLength(1);
  });
});

const record: RecordForm = {
  kind: "record",
  name: "Sample",
  fields: [
    { origin: 0, name: "id", type: "String" },
    { origin: 1, name: "kind", type: "Kind" },
  ],
};

describe("F-323 record form", () => {
  it("F-323 UX-41: the record form adds, renames and retypes fields and shows the field-read note", () => {
    const result = render(record);
    expect(field("name")?.value).toBe("Sample");
    expect(field("fields.0.name")?.value).toBe("id");
    expect(field("fields.1.type")?.value).toBe("Kind");
    expect(host.textContent).toContain(
      "Renaming a field doesn't change the code that reads it.",
    );
    type(field("fields.0.name") as HTMLInputElement, "name");
    expect((result(0) as RecordForm).fields[0]?.name).toBe("name");
    type(field("fields.1.type") as HTMLInputElement, "Kind?");
    expect((result(1) as RecordForm).fields[1]?.type).toBe("Kind?");
    click(button("Add field"));
    expect((result(2) as RecordForm).fields).toHaveLength(3);
    click(button("Remove kind"));
    expect((result(3) as RecordForm).fields.map((f) => f.name)).toEqual(["id"]);
    type(field("name") as HTMLInputElement, "Sample2");
    expect((result(4) as RecordForm).name).toBe("Sample2");
  });
});

const fn: FunctionForm = {
  kind: "function",
  name: "greet",
  params: [
    { origin: 0, kind: "named", name: "name", type: "String" },
    { origin: 1, kind: "code", text: "def times = 2" },
  ],
  returnType: "String",
  legacyReturn: false,
  body: "return name",
};

describe("F-323 function form", () => {
  it("F-323 UX-41: the function form edits params, return type and body; code rows are read-only", () => {
    const result = render(fn);
    expect(field("parameters.0.name")?.value).toBe("name");
    expect(field("parameters.0.type")?.value).toBe("String");
    expect(field("parameters.1.name")).toBeNull();
    expect(host.textContent).toContain("def times = 2");
    expect(host.textContent).toContain("Kept as written");
    expect(field("returnType")?.value).toBe("String");
    expect(field("body")?.value).toBe("return name");
    type(field("parameters.0.type") as HTMLInputElement, "String?");
    expect((result(0) as FunctionForm).params[0]).toMatchObject({
      type: "String?",
    });
    type(field("returnType") as HTMLInputElement, "Integer");
    expect((result(1) as FunctionForm).returnType).toBe("Integer");
    type(field("body") as unknown as HTMLTextAreaElement, "return 1");
    expect((result(2) as FunctionForm).body).toBe("return 1");
    click(button("Add parameter"));
    expect((result(3) as FunctionForm).params).toHaveLength(3);
    click(button("Remove name"));
    expect((result(4) as FunctionForm).params).toHaveLength(1);
    // a legacy return type is shown, not edited
    render({ ...fn, legacyReturn: true, returnType: "String" });
    expect(field("returnType")).toBeNull();
    expect(host.textContent).toContain("Written before the name");
  });
});

const include: IncludeForm = {
  kind: "include",
  source: "./lib/x.nf",
  sourceReadOnly: false,
  entriesReadOnly: false,
  entries: [
    { origin: 0, name: "greet", alias: "" },
    { origin: 1, name: "shout", alias: "loud" },
  ],
};

describe("F-323 include form", () => {
  it("F-323 UX-41: the include form edits aliases and entries; a read-only source is disabled", () => {
    const result = render(include);
    expect(field("source")?.value).toBe("./lib/x.nf");
    expect(field("source")?.matches(":disabled")).toBe(false);
    expect(field("entries.1.alias")?.value).toBe("loud");
    type(field("entries.0.alias") as HTMLInputElement, "hello");
    expect((result(0) as IncludeForm).entries[0]?.alias).toBe("hello");
    type(field("entries.1.name") as HTMLInputElement, "yell");
    expect((result(1) as IncludeForm).entries[1]?.name).toBe("yell");
    click(button("Add entry"));
    expect((result(2) as IncludeForm).entries).toHaveLength(3);
    click(button("Remove greet"));
    expect((result(3) as IncludeForm).entries.map((e) => e.name)).toEqual([
      "shout",
    ]);
    render({ ...include, source: "nf-core/fastqc", sourceReadOnly: true });
    expect(field("source")?.matches(":disabled")).toBe(true);
    expect(host.textContent).toContain("registry module");
    render({
      ...include,
      source: "plugin/nf-x",
      sourceReadOnly: true,
      entriesReadOnly: true,
    });
    expect(field("entries.0.alias")?.matches(":disabled")).toBe(true);
    expect(button("Add entry")).toBeUndefined();
  });
});
