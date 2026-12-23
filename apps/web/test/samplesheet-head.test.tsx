// @vitest-environment jsdom
// The line above a samplesheet schema's table (F-721, FI-13).
import type { SamplesheetRow, SamplesheetsView } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problemsStore } from "../src/problems/problems-store";
import SamplesheetHead from "../src/schema/samplesheet-head";
import { rowOf, viewOf } from "./samplesheet-fixtures";
import { click, listOf, openSelect, pickOption } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "assets/schema_fubar.json";
const row = (over: Partial<SamplesheetRow> = {}): SamplesheetRow =>
  rowOf("reads", PATH, {
    record: { name: "Sample", path: "main.nf" },
    ...over,
  });
const view = (over: Partial<SamplesheetsView> = {}): SamplesheetsView =>
  viewOf({
    params: [
      { name: "reads", type: "Path", record: null, linked: PATH },
      { name: "other", type: "Path", record: null, linked: "assets/o.json" },
      { name: "genome", type: "Path", record: null, linked: null },
    ],
    ...over,
  });

let root: Root;
let host: HTMLElement;
const spies = {
  onLink: vi.fn(),
  onUnlink: vi.fn(async () => {}),
  onOpenParams: vi.fn(),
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
const show = (r: SamplesheetRow | null, over: Partial<SamplesheetsView> = {}) =>
  act(() =>
    root.render(
      <SamplesheetHead view={view(over)} row={r} path={PATH} {...spies} />,
    ),
  );
const trigger = () =>
  host.querySelector(".select-trigger") as HTMLButtonElement;
const status = () => host.querySelector(".sheet-status");

describe("F-721 samplesheet head", () => {
  it("F-721 FI-13: a linked file names its param, which can move to a free one", () => {
    show(row());
    expect(host.textContent).toContain("Checks the file given to");
    expect(trigger().textContent).toBe("--reads");
    openSelect(trigger());
    const options = [...listOf(trigger()).querySelectorAll('[role="option"]')];
    expect(options[1]?.getAttribute("aria-disabled")).toBe("true");
    expect(options[1]?.textContent).toContain("Uses assets/o.json");
    act(() => (options[2] as HTMLElement).click());
    expect(spies.onLink).toHaveBeenCalledWith("genome", "reads");
  });

  it("F-721 FI-13: Unlink names the file and the param", async () => {
    show(row());
    const unlink = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Unlink",
    ) as HTMLButtonElement;
    expect(unlink.getAttribute("aria-label")).toBe(
      `Unlink ${PATH} from --reads`,
    );
    await act(async () => unlink.click());
    expect(spies.onUnlink).toHaveBeenCalledWith("reads");
    expect(document.activeElement).toBe(trigger());
  });

  it("F-721 FI-13: an unlinked file offers a choice and says nothing checks it", () => {
    show(null);
    expect(trigger().textContent).toBe("Choose a parameter");
    expect(host.textContent).toContain(
      "No parameter uses this file, so a run won't check anything against it.",
    );
    expect(status()).toBeNull();
    expect(host.textContent).not.toContain("Unlink");
    pickOption(trigger(), "genome");
    expect(spies.onLink).toHaveBeenCalledWith("genome", undefined);
  });

  it("F-603 F-721 FI-13: a matching record is named, with its file when it isn't the entry script", () => {
    show(row());
    expect(status()?.textContent).toBe("Matches record Sample");
    expect(status()?.querySelector("svg")).not.toBeNull();
    show(row({ record: { name: "Sample", path: "modules/a.nf" } }));
    expect(status()?.textContent).toBe("Matches record Sample in modules/a.nf");
  });

  it("F-721 FI-13: differences from the record are counted and open the Problems view that has them", () => {
    const showView = vi.spyOn(problemsStore.getState(), "show");
    problemsStore.setState({ show: showView as never });
    show(row({ warnings: 1 }));
    expect(status()?.textContent).toBe("1 difference from record Sample");
    click(status() as HTMLElement);
    expect(showView).toHaveBeenLastCalledWith("problems");
    show(row({ suggestions: 2 }));
    expect(status()?.textContent).toBe("2 differences from record Sample");
    click(status() as HTMLElement);
    expect(showView).toHaveBeenLastCalledWith("suggestions");
  });

  it("F-603 F-721 FI-13: with no record it says so", () => {
    show(row({ record: null }));
    expect(status()?.textContent).toBe(
      "No record type matches this samplesheet schema.",
    );
  });

  it("F-721 FI-13: with a parameter schema that can't be read the Select is off and Params is a click away", () => {
    show(null, { schema: "unreadable" });
    expect(trigger().disabled).toBe(true);
    click(host.querySelector(".btn-link") as HTMLElement);
    expect(spies.onOpenParams).toHaveBeenCalled();
  });

  it("F-721 FI-13: a param whose entry isn't an object can't be picked, and says why", () => {
    show(null, {
      params: [
        {
          name: "bad",
          type: "Path",
          record: null,
          linked: null,
          badEntry: true,
        },
      ],
    });
    openSelect(trigger());
    const option = listOf(trigger()).querySelector('[role="option"]');
    expect(option?.getAttribute("aria-disabled")).toBe("true");
    expect(option?.textContent).toContain(
      "Its entry in nextflow_schema.json isn't an object",
    );
  });
});
