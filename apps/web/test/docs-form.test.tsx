// @vitest-environment jsdom
import type { LegacyProcessForm, TypedProcessForm } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsForm } from "../src/popup/docs-form";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const typed: TypedProcessForm = {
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
  stage: [],
  outputs: [
    {
      origin: 0,
      name: "text",
      type: "Path",
      mode: "file",
      value: "greeting.txt",
      description: "",
    },
  ],
  topics: [],
  directives: [],
  script: { label: "script", text: "echo hi" },
  stub: null,
  kept: [],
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

const type = (name: string, value: string) =>
  act(async () => {
    const input = host.querySelector(`[data-field="${name}"]`) as
      | HTMLInputElement
      | HTMLTextAreaElement;
    const proto =
      input.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("F-711 docs form", () => {
  it("F-711 step 7 UX-46 LA-50: the Docs tab edits the process, input and output descriptions in the draft", async () => {
    const onChange = vi.fn();
    await act(async () =>
      root.render(<DocsForm draft={typed} fields={[]} onChange={onChange} />),
    );
    const draftOf = () =>
      onChange.mock.calls.at(-1)?.[0](typed) as TypedProcessForm;
    expect(
      [...host.querySelectorAll(".form-row > label")].map((l) => l.textContent),
    ).toEqual(["Description", "name", "text"]);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Inputs",
      "Outputs",
    ]);
    await type("description", "Greets.");
    expect(draftOf().description).toBe("Greets.");
    await type("inputs.0.description", "Who to greet");
    expect(draftOf().inputs[0]).toMatchObject({ description: "Who to greet" });
    await type("outputs.0.description", "The file");
    expect(draftOf().outputs[0]).toMatchObject({ description: "The file" });
    // the record input is kept as code: no row
    expect(
      host.querySelector('[data-field="inputs.1.description"]'),
    ).toBeNull();
    expect(host.querySelector(".popup-field-label")).toBeNull();
  });

  it("F-711 step 7 UX-46: a legacy process lists its named inputs and its outputs", async () => {
    const legacy = {
      kind: "legacyProcess",
      name: "OLD",
      description: "",
      docKept: [],
      inputs: [
        {
          origin: 0,
          kind: "qualified",
          qualifier: "val",
          arg: "x",
          options: "",
          components: [],
          description: "",
        },
        {
          origin: 1,
          kind: "qualified",
          qualifier: "stdin",
          arg: "",
          options: "",
          components: [],
          description: "",
        },
      ],
      outputs: [
        {
          origin: 0,
          kind: "qualified",
          qualifier: "path",
          arg: "'a'",
          options: "",
          components: [],
          emit: "a",
          optional: false,
          topic: "",
          description: "",
        },
      ],
      directives: [],
      script: { label: "script", text: "" },
      stub: null,
      kept: [],
    } as unknown as LegacyProcessForm;
    const onChange = vi.fn();
    await act(async () =>
      root.render(<DocsForm draft={legacy} fields={[]} onChange={onChange} />),
    );
    expect(
      [...host.querySelectorAll(".form-row > label")].map((l) => l.textContent),
    ).toEqual(["Description", "x", "a"]);
    await type("outputs.0.description", "The a file");
    const change = onChange.mock.calls.at(-1)?.[0] as (
      d: LegacyProcessForm,
    ) => LegacyProcessForm;
    expect(change(legacy).outputs[0]).toMatchObject({
      description: "The a file",
    });
  });
});
