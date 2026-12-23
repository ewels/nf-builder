// @vitest-environment jsdom
// The Samplesheets page's forms (F-721, FI-13): none, Add samplesheet and a missing file.
import type {
  ApplyOutcome,
  SamplesheetParamView,
  SamplesheetsView,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SamplesheetForm, { MissingSheet } from "../src/schema/samplesheet-form";
import { rowOf, viewOf } from "./samplesheet-fixtures";
import { click, pickOption, press } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const param = (
  name: string,
  over: Partial<SamplesheetParamView> = {},
): SamplesheetParamView => ({
  name,
  type: "Path",
  record: null,
  linked: null,
  ...over,
});
const READS = param("reads", {
  type: "Channel<Sample>",
  record: { name: "Sample", path: "main.nf", columns: 4 },
});
const view = (over: Partial<SamplesheetsView> = {}): SamplesheetsView =>
  viewOf({ params: [param("genome"), READS], ...over });
const refusal = (path: string): ApplyOutcome => ({
  ok: false,
  revision: 1,
  code: "invalid",
  message: `${path} already exists. Nothing was changed.`,
  path,
  problems: [],
});

let root: Root;
let host: HTMLElement;
const spies = {
  onCreate: vi.fn(async (): Promise<ApplyOutcome | null> => null),
  onUseFile: vi.fn(),
  onCancel: vi.fn(),
  onWorkflow: vi.fn(),
  onOpenParams: vi.fn(),
  onUnlink: vi.fn(),
};
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});
const show = (over: Partial<SamplesheetsView> = {}, adding = false) =>
  act(() =>
    root.render(
      <SamplesheetForm view={view(over)} adding={adding} {...spies} />,
    ),
  );
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent === name,
  ) as HTMLButtonElement;
const file = () => host.querySelector('input[type="text"]') as HTMLInputElement;
const trigger = () =>
  host.querySelector(".select-trigger") as HTMLButtonElement;
const columns = () =>
  [...host.querySelectorAll(".sheet-radio")].map((label) => [
    label.textContent,
    label.querySelector("input")?.checked,
  ]);
function type(value: string): void {
  const input = file();
  const set = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("F-721 samplesheet form", () => {
  it("F-721 FI-13: starts on the first free param with a record, a fresh path and its columns", () => {
    show({ files: [{ path: "assets/schema_reads.json", accepted: true }] });
    expect(host.querySelector("h3")?.textContent).toBe(
      "No samplesheets in this pipeline",
    );
    expect(trigger().textContent).toBe("reads Channel<Sample>");
    expect(file().value).toBe("assets/schema_reads_2.json");
    expect(columns()).toEqual([
      ["From record Sample (4 columns)", true],
      ["Start blank", false],
    ]);
    expect(button("Add samplesheet").className).toContain("btn-primary");
    expect(button("Use a file in the project…").className).toContain(
      "btn-secondary",
    );
    expect(button("Cancel")).toBeUndefined();
    expect(host.textContent).toContain(
      "Also links the file to the parameter in nextflow_schema.json.",
    );
  });

  it("F-721 FI-13: the path follows the param until one is typed; a param with no record only starts blank", async () => {
    show({ schema: "missing" });
    expect(host.textContent).toContain(
      "Also creates nextflow_schema.json, which links the file to the parameter.",
    );
    pickOption(trigger(), "genome");
    expect(file().value).toBe("assets/schema_genome.json");
    expect(columns()).toEqual([["Start blank", true]]);
    type("sheets/mine.json");
    pickOption(trigger(), "reads");
    expect(file().value).toBe("sheets/mine.json");
    await act(async () => click(button("Add samplesheet")));
    expect(spies.onCreate).toHaveBeenCalledWith(
      "reads",
      "sheets/mine.json",
      "record",
    );
  });

  it("F-721 FI-13: Add samplesheet focuses its heading; Cancel and Escape leave it", () => {
    show({}, true);
    expect(document.activeElement?.textContent).toBe("Add a samplesheet");
    click(button("Cancel"));
    press(file(), "Escape");
    expect(spies.onCancel).toHaveBeenCalledTimes(2);
  });

  it("F-721 FI-13: a refusal about the path is under File, any other under the buttons; the form stays filled", async () => {
    spies.onCreate.mockResolvedValueOnce(refusal("x.json"));
    show();
    type("x.json");
    await act(async () => click(button("Add samplesheet")));
    expect(file().value).toBe("x.json");
    expect(file().getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "x.json already exists. Nothing was changed.",
    );
    expect(host.querySelector(".page-error")).toBeNull();
    spies.onCreate.mockResolvedValueOnce(refusal("nextflow_schema.json"));
    await act(async () => click(button("Add samplesheet")));
    expect(host.querySelector(".page-error")?.textContent).toBe(
      "nextflow_schema.json already exists. Nothing was changed.",
    );
    expect(file().getAttribute("aria-invalid")).not.toBe("true");
  });

  it("F-721 FI-13: with no param that can name a file it asks for one and leads to Workflow", () => {
    show({ params: [] });
    expect(host.querySelector("h3")?.textContent).toBe("Add a parameter first");
    expect(host.textContent).toContain(
      "A samplesheet is a file given to a parameter, and main.nf has none that takes a file. Drag Params onto the canvas and give it the type Path.",
    );
    click(button("Go to Workflow"));
    expect(spies.onWorkflow).toHaveBeenCalled();
  });

  it("F-721 FI-13: with every param taken or the parameter schema unreadable the primary button is off", () => {
    show({ params: [param("reads", { linked: "a.json" })] }, true);
    expect(host.textContent).toContain(
      "Every parameter that takes a file already has a samplesheet. Unlink one first.",
    );
    expect(button("Add samplesheet").disabled).toBe(true);
    show({ schema: "unreadable" });
    expect(host.textContent).toContain(
      "nextflow_schema.json can't be read. Fix it first.",
    );
    expect(button("Add samplesheet").disabled).toBe(true);
    click(button("Open parameters"));
    expect(spies.onOpenParams).toHaveBeenCalled();
  });

  it("F-721 FI-13: a missing file is created with its param's columns, or unlinked", async () => {
    const path = "assets/schema_reads.json";
    act(() =>
      root.render(
        <MissingSheet
          view={view({ params: [{ ...READS, linked: path }] })}
          row={rowOf("reads", path, { status: "missing", columns: null })}
          path={path}
          onCreate={spies.onCreate}
          onUnlink={spies.onUnlink}
        />,
      ),
    );
    expect(columns()[0]).toEqual(["From record Sample (4 columns)", true]);
    await act(async () => click(button("Create file")));
    expect(spies.onCreate).toHaveBeenCalledWith("reads", path, "record");
    click(button("Unlink"));
    expect(spies.onUnlink).toHaveBeenCalledWith("reads");
  });

  it("F-721 QA-11: after a refusal the focus is on the File field for a path error, else on the button", async () => {
    let done: (outcome: ApplyOutcome) => void = () => {};
    spies.onCreate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    show();
    const add = button("Add samplesheet");
    add.focus();
    act(() => click(add));
    // busy, but still where the focus can stay, and a second press does nothing
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(add.disabled).toBe(false);
    act(() => click(add));
    expect(spies.onCreate).toHaveBeenCalledTimes(1);
    await act(async () => done(refusal("assets/schema_reads.json")));
    expect(document.activeElement).toBe(file());
    spies.onCreate.mockResolvedValueOnce(refusal("nextflow_schema.json"));
    add.focus();
    await act(async () => click(add));
    expect(document.activeElement).toBe(add);
  });

  it("F-721 FI-13: a param whose entry isn't an object is never the one a new sheet starts on", () => {
    show({ params: [{ ...READS, badEntry: true }, param("genome")] });
    expect(trigger().textContent).toContain("genome");
  });

  it("F-721 FI-13: with no free param and a bad entry it sends to the list for why", () => {
    show({
      params: [
        param("reads", { linked: "a.json" }),
        param("genome", { badEntry: true }),
      ],
    });
    expect(host.textContent).toContain(
      "No parameter is free. Open the list to see why.",
    );
    expect(host.textContent).not.toContain("already has a samplesheet");
  });
});
