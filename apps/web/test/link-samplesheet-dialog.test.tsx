// @vitest-environment jsdom
// Linking a file to a param (F-721, FI-13).
import type { ApplyOutcome, SamplesheetsView } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LinkSamplesheetDialog from "../src/schema/link-samplesheet-dialog";
import { viewOf } from "./samplesheet-fixtures";
import { click, listOf, openSelect } from "./ui-helpers";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const view = (over: Partial<SamplesheetsView> = {}): SamplesheetsView =>
  viewOf({
    unlinked: [{ path: "assets/b.json", columns: 1 }],
    params: [{ name: "reads", type: "Path", record: null, linked: null }],
    files: [
      { path: "a.json", accepted: false },
      { path: "assets/b.json", accepted: true },
    ],
    ...over,
  });

let root: Root;
let host: HTMLElement;
const spies = {
  onLink: vi.fn(async (): Promise<ApplyOutcome | null> => null),
  onClose: vi.fn(),
};
beforeEach(() => {
  // jsdom has no modal dialogs
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});
const show = (path: string | null, over: Partial<SamplesheetsView> = {}) =>
  act(() =>
    root.render(
      <LinkSamplesheetDialog view={view(over)} path={path} {...spies} />,
    ),
  );
const submit = () =>
  host.querySelector('button[type="submit"]') as HTMLButtonElement;
const ok: ApplyOutcome = {
  ok: true,
  revision: 2,
  files: [],
  remodelled: [],
  workflows: [],
  history: {} as never,
  patches: [],
  inverse: [],
};

describe("F-721 link samplesheet dialog", () => {
  it("F-721 step 5 FI-13: from Link… the file is given and Link sends it", async () => {
    spies.onLink.mockResolvedValueOnce(ok);
    show("assets/b.json");
    expect(host.querySelector("h2")?.textContent).toBe("Link samplesheet");
    expect(host.querySelector(".sheet-dialog-file")?.textContent).toBe(
      "assets/b.json",
    );
    await act(async () => click(submit()));
    expect(spies.onLink).toHaveBeenCalledWith("reads", "assets/b.json");
    expect(spies.onClose).toHaveBeenCalled();
  });

  it("F-721 FI-13: from a project file, those the reader takes come first and the others say what they are", async () => {
    show(null);
    expect(host.querySelector("h2")?.textContent).toBe(
      "Use a file in the project",
    );
    const trigger = host.querySelector(".select-trigger") as HTMLButtonElement;
    expect(trigger.textContent).toBe("assets/b.json");
    openSelect(trigger);
    const options = [...listOf(trigger).querySelectorAll('[role="option"]')];
    expect(options.map((o) => o.textContent)).toEqual([
      "assets/b.json",
      "a.jsonNot a samplesheet schema yet",
    ]);
  });

  it("F-721 FI-13: a refusal stays in the dialog", async () => {
    spies.onLink.mockResolvedValueOnce({
      ok: false,
      revision: 1,
      code: "invalid",
      message: "Refused.",
      path: null,
      problems: [],
    } as unknown as ApplyOutcome);
    show("assets/b.json");
    await act(async () => click(submit()));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Refused.");
    expect(spies.onClose).not.toHaveBeenCalled();
  });

  it("F-721 FI-13: with no file or no free param, Link is off and it says why", () => {
    show(null, { files: [], unlinked: [] });
    expect(host.textContent).toContain(
      "This project has no other JSON files. Add one in Files first.",
    );
    expect(submit().disabled).toBe(true);
    show("assets/b.json", { params: [] });
    expect(host.textContent).toContain("has none that takes a file");
    expect(submit().disabled).toBe(true);
  });

  it("F-721 QA-11: Link stays focusable while busy and after a refusal, and sends once", async () => {
    let done: (outcome: ApplyOutcome) => void = () => {};
    spies.onLink.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    show("assets/b.json");
    submit().focus();
    act(() => click(submit()));
    expect(submit().disabled).toBe(false);
    expect(submit().getAttribute("aria-disabled")).toBe("true");
    act(() => click(submit()));
    expect(spies.onLink).toHaveBeenCalledTimes(1);
    await act(async () =>
      done({ ok: false, message: "Refused." } as ApplyOutcome),
    );
    expect(document.activeElement).toBe(submit());
    expect(submit().getAttribute("aria-disabled")).toBeNull();
  });

  it("F-721 FI-13: with a param that has a bad entry it doesn't claim they all have a samplesheet", () => {
    show("assets/b.json", {
      params: [
        { name: "reads", type: "Path", record: null, linked: "a.json" },
        {
          name: "bad",
          type: "Path",
          record: null,
          linked: null,
          badEntry: true,
        },
      ],
    });
    expect(host.textContent).toContain(
      "No parameter is free. Open the list to see why.",
    );
    expect(host.textContent).not.toContain("already has a samplesheet");
  });
});
