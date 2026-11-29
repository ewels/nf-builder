// @vitest-environment jsdom
import type {
  ChainForm,
  DeclarationForm,
  FactoryForm,
  FormChoices,
  OutputsForm,
  ParamsForm,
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
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);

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
    click(button("Remove param extra"));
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
    click(button("Remove output a_file"));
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
    click(button("Remove operator map"));
    expect((result(3) as ChainForm).steps).toHaveLength(2);
    click(button("Add operator"));
    expect((result(4) as ChainForm).steps.at(-1)).toMatchObject({
      origin: null,
      kind: "step",
    });
  });

  it("F-305: the operators come from the choices", () => {
    render(chain);
    const options = [...host.querySelectorAll("datalist option")].map(
      (o) => (o as HTMLOptionElement).value,
    );
    expect(options).toEqual(["map", "filter", "view"]);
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
    click(button("Remove argument checkIfExists"));
    expect((result(2) as FactoryForm).args).toHaveLength(1);
  });
});
