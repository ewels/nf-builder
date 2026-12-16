// @vitest-environment jsdom
import type { DirectiveChoice } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DirectivePicker } from "../src/popup/directive-picker";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const choices: DirectiveChoice[] = [
  {
    name: "cpus",
    summary: "The number of CPUs.",
    kind: "integer",
    mode: "expression",
    defaultArgs: "1",
  },
  {
    name: "memory",
    summary: "The memory a task may use.",
    kind: "memory",
    mode: "expression",
    defaultArgs: "1.GB",
  },
  {
    name: "container",
    summary: "The image to run in.",
    kind: "string",
    mode: "string",
    defaultArgs: "",
  },
];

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

const options = () =>
  [...host.querySelectorAll('[role="option"]')].map(
    (o) => (o.querySelector(".directive-name") as HTMLElement).textContent,
  );
const search = () =>
  host.querySelector('[role="combobox"]') as HTMLInputElement;
const type = (text: string) =>
  act(() => {
    const input = search();
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = (key: string) =>
  act(() => {
    search().dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

describe("F-303 directive picker", () => {
  it("F-303 UX-41 UX-70: typing filters by name and summary, arrows and Enter add, and No directives match. shows when empty", async () => {
    const onPick = vi.fn();
    await act(async () =>
      root.render(
        <DirectivePicker
          choices={choices}
          onPick={onPick}
          onClose={() => undefined}
        />,
      ),
    );
    expect(options()).toEqual(["container", "cpus", "memory"]);
    const list = host.querySelector('[role="listbox"]') as HTMLElement;
    expect(search().getAttribute("aria-controls")).toBe(list.id);
    await type("MEM");
    expect(options()).toEqual(["memory"]);
    await type("image");
    expect(options()).toEqual(["container"]);
    await type("");
    await press("ArrowDown");
    await press("Enter");
    expect(onPick).toHaveBeenCalledWith(choices[0]);
    await type("storeDir");
    expect(options()).toEqual([]);
    expect(host.textContent).toContain("No directives match.");
    await press("Enter");
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("F-303 UX-41: the active option is announced with aria-activedescendant, and ArrowUp stops at the first", async () => {
    await act(async () =>
      root.render(
        <DirectivePicker
          choices={choices}
          onPick={() => undefined}
          onClose={() => undefined}
        />,
      ),
    );
    await press("ArrowDown");
    const active = search().getAttribute("aria-activedescendant");
    expect(
      host.querySelector(`#${active}`)?.getAttribute("aria-selected"),
    ).toBe("true");
    await press("ArrowUp");
    await press("ArrowUp");
    expect(options()[0]).toBe("container");
    const first = host.querySelector('[role="option"]');
    expect(first?.getAttribute("aria-selected")).toBe("true");
  });

  it("F-303 UX-41: clicking an option adds it", async () => {
    const onPick = vi.fn();
    await act(async () =>
      root.render(
        <DirectivePicker
          choices={choices}
          onPick={onPick}
          onClose={() => undefined}
        />,
      ),
    );
    await act(async () => {
      (host.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    });
    expect(onPick).toHaveBeenCalledWith(choices[1]);
  });

  it("F-711 step 5: Escape on empty closes the picker; with text it only clears the text; it has the focus and no visible label", async () => {
    const onClose = vi.fn();
    await act(async () =>
      root.render(
        <DirectivePicker
          choices={choices}
          onPick={() => undefined}
          onClose={onClose}
        />,
      ),
    );
    expect(document.activeElement).toBe(search());
    expect(search().getAttribute("aria-label")).toBe("Add a directive");
    expect(host.querySelector("label")).toBeNull();
    await type("cp");
    await press("Escape");
    expect(search().value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
    await press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("F-303 directive summaries", () => {
  it("F-303 UX-41: summaries drop the 'The X directive allows…' preamble", async () => {
    const { shortSummary } = await import("../src/popup/directive-picker");
    expect(
      shortSummary(
        "The `conda` directive allows for the definition of the process dependencies using Conda.",
      ),
    ).toBe("Define the process dependencies using Conda");
    expect(
      shortSummary(
        "The `clusterOptions` directive allows the usage of any native option.",
      ),
    ).toBe("Use any native option");
    expect(
      shortSummary(
        "The `cpus` directive allows you to define the number of CPUs.",
      ),
    ).toBe("Define the number of CPUs");
  });

  it("F-303 UX-41: an e.g. or i.e. aside doesn't cut a summary short", async () => {
    const { shortSummary } = await import("../src/popup/directive-picker");
    expect(
      shortSummary(
        "The `accelerator` directive allows you to request hardware accelerators (e.g. GPUs) for the task execution.",
      ),
    ).toBe("Request hardware accelerators for the task execution");
    expect(
      shortSummary(
        "The `echo` directive allows you to print the process standard output to Nextflow's standard output, i.e. the console.",
      ),
    ).toBe("Print the process standard output to Nextflow's standard output");
    expect(
      shortSummary(
        "The `memory` directive allows you to define how much memory is required by each task. Can be a string (e.g. `8 GB`).",
      ),
    ).toBe("Define how much memory is required by each task");
  });
});
