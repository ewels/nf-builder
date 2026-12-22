// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ParamsMissing, { ParamsMissingView } from "../src/schema/params-missing";
import { schemaStore } from "../src/schema/schema-store";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const originals = schemaStore.getState();
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  schemaStore.setState({ create: originals.create, tabs: {} });
  pageStore.getState().reset();
});

const rows = [
  { name: "reads", type: "Channel<Sample>", required: true },
  { name: "genome", type: "Path", required: true },
  { name: "aligner", type: "String", required: false },
];
const view = (over: Partial<Parameters<typeof ParamsMissingView>[0]> = {}) =>
  act(() =>
    root.render(
      <ParamsMissingView
        entry="main.nf"
        rows={rows}
        busy={false}
        error={null}
        onCreate={() => {}}
        {...over}
      />,
    ),
  );
const button = () => host.querySelector("button") as HTMLButtonElement;

describe("parameters page with no schema", () => {
  it("F-720 step 2 FI-10 ADR-0132: the params of the entry script with their types, and required where Nextflow needs them", () => {
    view();
    expect(host.querySelector("h3")?.textContent).toBe(
      "Describe this pipeline's parameters",
    );
    expect(host.textContent).toContain(
      "The schema gives each parameter a description, a default and rules. It is used to check inputs, print help and build launch forms.",
    );
    expect(host.querySelector(".params-card-head")?.textContent).toBe(
      "Starts with the 3 parameters in main.nf",
    );
    expect(
      [...host.querySelectorAll(".params-card li")].map((li) =>
        [...li.querySelectorAll("span")].map((s) => s.textContent),
      ),
    ).toEqual([
      ["", "reads", "Channel<Sample>", "required"],
      ["", "genome", "Path", "required"],
      ["", "aligner", "String", ""],
    ]);
    expect(button().textContent).toBe("Create schema");
    expect(host.textContent).toContain(
      "Adds nextflow_schema.json. You can undo this.",
    );
  });

  it("F-720 step 2: one parameter reads in the singular, and none says so and keeps the button", () => {
    view({ rows: rows.slice(0, 1) });
    expect(host.querySelector(".params-card-head")?.textContent).toBe(
      "Starts with the 1 parameter in main.nf",
    );
    view({ rows: [] });
    expect(host.querySelector(".params-card")?.textContent).toBe(
      "main.nf declares no parameters yet. The schema starts empty.",
    );
    expect(button().disabled).toBe(false);
  });

  it("F-720 step 2: busy disables the button and an error shows under it", () => {
    view({ busy: true, error: "No." });
    expect(button().disabled).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("No.");
  });

  const missing = {
    status: "ready" as const,
    revision: 1,
    message: null,
    selected: null,
    expanded: [],
    focus: null,
    notice: null,
    view: {
      status: "missing",
      offers: [
        {
          name: "genome",
          entry: { type: "string", required: true },
          range: {},
        },
      ],
      usedBy: ["main.nf"],
    } as never,
  };

  it("F-720 step 2: Create schema opens the new file in Form, and a refusal says why", async () => {
    const create = vi.fn(async () => ({ ok: false, message: "No." }) as never);
    schemaStore.setState({
      create,
      tabs: { "nextflow_schema.json": missing },
    });
    pageStore.getState().setMode("nextflow_schema.json", "code");
    await act(async () => root.render(<ParamsMissing />));
    // with no form to ask, the JSON type stands in
    expect(host.querySelector(".params-card li")?.textContent).toBe(
      "genomestringrequired",
    );
    await act(async () => button().click());
    expect(create).toHaveBeenCalledWith("nextflow_schema.json");
    expect(pageStore.getState().modes["nextflow_schema.json"]).toBe("graph");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("No.");
    expect(button().disabled).toBe(false);
  });
});
