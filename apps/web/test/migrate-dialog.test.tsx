// @vitest-environment jsdom
import type {
  FormChoices,
  LegacyProcessForm,
  MigrationPreview,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const preview: MigrationPreview = {
  revision: 1,
  legacy: "process LEGACY_COUNT {\n}",
  typed: "process LEGACY_COUNT {\n    input:\n    meta: \n}",
  files: [{ path: "main.nf", reads: 2 }],
};
const migrationPreview = vi.fn(async () => preview);
vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ migrationPreview }),
}));

import EditPopup from "../src/popup/edit-popup";
import { MigrateDialog } from "../src/popup/migrate-dialog";
import { popupStore } from "../src/popup/popup-store";
import { readOnlyStore } from "../src/read-only/read-only-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

const form: LegacyProcessForm = {
  kind: "legacyProcess",
  name: "LEGACY_COUNT",
  description: "",
  docKept: [],
  inputs: [],
  outputs: [],
  directives: [],
  script: { label: "script", text: '"echo"' },
  stub: null,
  kept: [],
};
const choices: FormChoices = {
  directives: [],
  stage: [],
  types: [],
  qualifiers: { inputs: ["path", "val"], outputs: ["path", "val"] },
};
const at = {
  kind: "declaration",
  path: "modules/local/legacy_count/main.nf",
  name: "LEGACY_COUNT",
} as const;
const inputs = [
  { name: "meta", qualifier: "val", type: "" },
  { name: "reads", qualifier: "path", type: "Path" },
] as const;

const open = (migration: unknown, extra: object = {}) =>
  popupStore.setState({
    status: "editing",
    opener: null,
    tab: null,
    node: null,
    at,
    revision: 1,
    original: form,
    draft: form,
    choices,
    section: "configure",
    focus: null,
    span: { start: 0, end: 0 },
    discarding: false,
    message: null,
    fields: [],
    code: {
      original: "",
      text: "",
      touched: false,
      baseForm: form,
      check: "valid",
      problems: [],
      message: null,
      parsed: null,
    },
    migration,
    migrating: false,
    ...extra,
  } as never);

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  readOnlyStore.setState({ readOnly: false });
  migrationPreview.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  popupStore.setState({ status: "closed" } as never, false);
});

const button = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === label) as
    | HTMLButtonElement
    | undefined;
const typeInto = async (name: string, value: string) => {
  const input = host.querySelector(
    `[data-field="migrate-type-${name}"]`,
  ) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("F-322 Migrate to typed popup", () => {
  it("F-322 step 1 UX-45: the popup has no Migrate button when the migration is null", async () => {
    open(null);
    await act(async () => root.render(<EditPopup />));
    expect(button("Migrate to typed")).toBeUndefined();
    expect(button("Apply")).toBeDefined();
  });

  it("F-322 step 1 UX-45: the popup shows the button when the migration is available", async () => {
    open({ inputs });
    await act(async () => root.render(<EditPopup />));
    expect(button("Migrate to typed")?.disabled).toBe(false);
  });

  it("F-322 step 1 UX-45: the button is not offered while the draft has edits that Apply would send", async () => {
    open({ inputs }, { draft: { ...form, description: "Edited." } });
    await act(async () => root.render(<EditPopup />));
    expect(button("Migrate to typed")).toBeUndefined();
  });

  it("F-322 step 3 F-703: no button in read-only mode", async () => {
    open({ inputs });
    readOnlyStore.setState({ readOnly: true });
    await act(async () => root.render(<EditPopup />));
    expect(button("Migrate to typed")).toBeUndefined();
  });

  it("F-322 step 3 UX-45: Cancel sends no command, and Confirm is disabled while a type is empty", async () => {
    open({ inputs }, { migrating: true });
    const confirm = vi.fn(async () => undefined);
    popupStore.setState({ confirmMigrate: confirm } as never);
    const onClose = vi.fn();
    await act(async () =>
      root.render(<MigrateDialog at={at} onClose={onClose} />),
    );
    expect(host.querySelector("h2")?.textContent).toBe(
      "Migrate LEGACY_COUNT to typed",
    );
    // meta has no type yet, reads defaults to Path
    expect(button("Confirm")?.disabled).toBe(true);
    expect(
      (
        host.querySelector(
          '[data-field="migrate-type-reads"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("Path");
    await act(async () => button("Confirm")?.click());
    expect(confirm).not.toHaveBeenCalled();
    await act(async () => button("Cancel")?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("F-322 step 3 UX-45: Confirm sends the types once all are given, and the preview asks for them", async () => {
    open({ inputs }, { migrating: true });
    const confirm = vi.fn(async () => undefined);
    popupStore.setState({ confirmMigrate: confirm } as never);
    await act(async () =>
      root.render(<MigrateDialog at={at} onClose={() => undefined} />),
    );
    await typeInto("meta", "Map");
    expect(button("Confirm")?.disabled).toBe(false);
    await act(async () => button("Confirm")?.click());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith([
      { name: "meta", type: "Map" },
      { name: "reads", type: "Path" },
    ]);
    await vi.waitFor(() =>
      expect(migrationPreview).toHaveBeenLastCalledWith({
        at,
        types: [
          { name: "meta", type: "Map" },
          { name: "reads", type: "Path" },
        ],
      }),
    );
    // the preview answer renders after a state update, so wait for it
    await vi.waitFor(() =>
      expect(host.textContent).toContain("main.nf (2 reads)"),
    );
  });
});
