// The Samplesheets page's store (F-721, FI-13): what it shows of the engine's listing, and its three actions.
import {
  EMPTY_HISTORY,
  type EngineApi,
  type ProjectSummary,
} from "@nf-builder/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { createCanvasStore } from "../src/canvas/canvas-store";
import {
  createSamplesheetsStore,
  freshSheetPath,
  selectSheet,
} from "../src/schema/samplesheets-store";
import { pageStore } from "../src/shell/page-store";
import { rowOf as row, viewOf } from "./samplesheet-fixtures";

const FUBAR = "assets/schema_fubar.json";
const DEFAULT = "assets/schema_input.json";
const OTHER = "assets/schema_other.json";

const file = (path: string, accepted = true) => ({ path, accepted });

describe("F-721 samplesheet selection", () => {
  const both = viewOf({
    linked: [row("reads", FUBAR), row("contrasts", OTHER)],
    unlinked: [{ path: DEFAULT, columns: 3 }],
    files: [file(FUBAR), file(OTHER), file(DEFAULT), file("a.json", false)],
  });

  it("F-721 FI-13: none without a samplesheet schema", () => {
    expect(selectSheet(viewOf(), null, null)).toEqual({ kind: "none" });
  });

  it("F-721 FI-13: the chosen file's row, linked or not; else the first linked, then the first unlinked", () => {
    expect(selectSheet(both, OTHER, null)).toMatchObject({
      kind: "linked",
      row: { param: "contrasts" },
    });
    expect(selectSheet(both, DEFAULT, null)).toEqual({
      kind: "unlinked",
      path: DEFAULT,
      columns: 3,
    });
    expect(selectSheet(both, "gone.json", null)).toMatchObject({
      row: { param: "reads" },
    });
    expect(
      selectSheet(viewOf({ unlinked: both.unlinked }), null, null),
    ).toMatchObject({ kind: "unlinked", path: DEFAULT });
  });

  it("F-721 FI-13: the row picked in the list wins while the chosen file is the one it was picked with", () => {
    const shared = viewOf({
      linked: [row("reads", FUBAR), row("other", FUBAR)],
    });
    const overlay = { kind: "row", param: "other", path: FUBAR } as const;
    expect(selectSheet(shared, FUBAR, overlay)).toMatchObject({
      row: { param: "other" },
    });
    // a file opened from elsewhere
    expect(selectSheet(both, OTHER, overlay)).toMatchObject({
      row: { param: "contrasts" },
    });
  });

  it("F-721 FI-13: a chosen JSON file that stopped being a samplesheet schema stays on the page", () => {
    expect(selectSheet(both, "a.json", null)).toEqual({
      kind: "unlinked",
      path: "a.json",
      columns: 0,
    });
  });

  it("F-721 FI-13: assets/schema_input.json is shown when nothing is listed", () => {
    expect(
      selectSheet(viewOf({ files: [file(DEFAULT, false)] }), null, null),
    ).toEqual({ kind: "unlinked", path: DEFAULT, columns: 0 });
  });

  it("F-720 F-721 FI-13: with a parameter schema that can't be read, every file is listed as not linked and the one shown stays", () => {
    const unreadable = viewOf({
      schema: "unreadable",
      unlinked: [
        { path: FUBAR, columns: 1 },
        { path: DEFAULT, columns: 1 },
      ],
      files: [file(FUBAR), file(DEFAULT)],
    });
    expect(selectSheet(unreadable, DEFAULT, null)).toMatchObject({
      kind: "unlinked",
      path: DEFAULT,
    });
    expect(selectSheet(unreadable, null, null)).toMatchObject({
      kind: "unlinked",
      path: FUBAR,
    });
    expect(selectSheet(viewOf({ schema: "unreadable" }), null, null)).toEqual({
      kind: "none",
    });
  });

  it("F-721 D9: a fresh path takes the param's name, then _2, _3", () => {
    expect(freshSheetPath("reads", [])).toBe("assets/schema_reads.json");
    expect(
      freshSheetPath("reads", [
        file("assets/schema_reads.json"),
        file("assets/schema_reads_2.json"),
      ]),
    ).toBe("assets/schema_reads_3.json");
  });
});

const summaryAt = (revision: number): ProjectSummary => ({
  revision,
  version: "26.10",
  files: [],
  workflows: [],
  layout: { state: "absent", message: null },
});

function setup(options: { refuse?: boolean; fails?: boolean } = {}) {
  const calls: unknown[] = [];
  let pulled = 0;
  let revision = 1;
  const engine = {
    open: async () => summaryAt(revision),
    project: async () => ({ revision, projection: null, positions: {} }),
    history: async () => EMPTY_HISTORY,
    samplesheets: async () => {
      pulled++;
      if (options.fails) throw new Error("The engine stopped.");
      return { revision, view: viewOf({ linked: [row("reads", FUBAR)] }) };
    },
    apply: async (command: unknown) => {
      calls.push(command);
      if (options.refuse)
        return {
          ok: false,
          revision,
          code: "invalid",
          message: "x.json already exists. Nothing was changed.",
          path: "x.json",
          problems: [],
        };
      revision++;
      return {
        ok: true,
        revision,
        files: [],
        remodelled: [],
        workflows: [],
        history: EMPTY_HISTORY,
        patches: [],
        inverse: [],
      };
    },
  } as unknown as EngineApi;
  const workspace = createCanvasStore(() => engine);
  const queue: (() => void)[] = [];
  const store = createSamplesheetsStore({
    engine: () => engine,
    workspace,
    pages: pageStore,
    schedule: (fn) => queue.push(fn),
  });
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 0));
      for (const fn of queue.splice(0)) fn();
    }
  };
  const open = async () => {
    await settle();
    workspace.setState({ summary: summaryAt(revision), session: 1 });
    store.getState().watch();
    await settle();
  };
  return { calls, store, workspace, settle, open, pulls: () => pulled };
}

describe("F-721 samplesheets store", () => {
  beforeEach(() => pageStore.getState().reset());

  it("F-721 FI-13: pulls the listing once per revision while watched", async () => {
    const { store, open, pulls, settle, workspace } = setup();
    await open();
    workspace.setState({ isDirty: false } as never);
    await settle();
    expect(pulls()).toBe(1);
    expect(store.getState()).toMatchObject({ status: "ready", revision: 1 });
    expect(store.getState().view?.linked).toHaveLength(1);
  });

  it("F-721 FI-13: a listing that fails says why", async () => {
    const { store, open } = setup({ fails: true });
    await open();
    expect(store.getState()).toMatchObject({
      status: "failed",
      message: "The engine stopped.",
    });
  });

  it("F-721 step 4 FI-13: create sends one command, shows the new file in its form and picks its row", async () => {
    const { calls, store, open } = setup();
    await open();
    pageStore.getState().setMode("assets/schema_x.json", "code");
    store.getState().startAdding();
    expect(store.getState().overlay).toEqual({ kind: "adding", path: null });
    await store.getState().create("reads", "assets/schema_x.json", "record");
    expect(calls).toEqual([
      {
        kind: "createSamplesheet",
        param: "reads",
        path: "assets/schema_x.json",
        columns: "record",
      },
    ]);
    expect(pageStore.getState().files.samplesheets).toBe(
      "assets/schema_x.json",
    );
    expect(pageStore.getState().modes["assets/schema_x.json"]).toBe("graph");
    expect(store.getState().overlay).toEqual({
      kind: "row",
      param: "reads",
      path: "assets/schema_x.json",
    });
    expect(store.getState().notice).toBe(
      "Add samplesheet assets/schema_x.json",
    );
  });

  it("F-721 step 5 FI-13: link picks the param's row; unlink keeps the file chosen", async () => {
    const { calls, store, open } = setup();
    await open();
    await store.getState().link("contrasts", FUBAR, "reads");
    expect(calls.at(-1)).toEqual({
      kind: "linkSamplesheet",
      param: "contrasts",
      path: FUBAR,
      from: "reads",
    });
    expect(store.getState().overlay).toEqual({
      kind: "row",
      param: "contrasts",
      path: FUBAR,
    });
    await store.getState().unlink("contrasts");
    expect(calls.at(-1)).toEqual({
      kind: "unlinkSamplesheet",
      param: "contrasts",
    });
    expect(store.getState().overlay).toBeNull();
    expect(pageStore.getState().files.samplesheets).toBe(FUBAR);
  });

  it("F-721 FI-13: a refusal changes neither the page's file nor the form", async () => {
    const { store, open } = setup({ refuse: true });
    await open();
    store.getState().startAdding();
    const outcome = await store.getState().create("reads", "x.json", "blank");
    expect(outcome?.ok).toBe(false);
    expect(store.getState().overlay).toEqual({ kind: "adding", path: null });
    expect(pageStore.getState().files.samplesheets).toBeNull();
    // said where it was asked, never by the status line too
    expect(store.getState().notice).toBeNull();
  });

  it("F-721 FI-13: a row or a file picked in the list is the page's file; another project drops everything", async () => {
    const { store, workspace, settle, open } = setup();
    await open();
    store.getState().chooseRow(row("reads", FUBAR));
    expect(pageStore.getState().files.samplesheets).toBe(FUBAR);
    store.getState().startAdding();
    store.getState().chooseUnlinked(DEFAULT);
    expect(store.getState().overlay).toBeNull();
    store.getState().startAdding();
    store.getState().cancelAdding();
    expect(store.getState().overlay).toBeNull();
    store.getState().startAdding();
    workspace.setState({ summary: null, session: 2 });
    await settle();
    expect(store.getState()).toMatchObject({ view: null, overlay: null });
  });

  it("F-721 AR-23: redo of a create or a link shows that file again, without opening the page", async () => {
    const { store, workspace, open } = setup();
    await open();
    store.getState().startAdding();
    await store.getState().create("reads", "assets/schema_x.json", "blank");
    for (const [label, param, path] of [
      ["Add samplesheet assets/schema_x.json", "reads", "assets/schema_x.json"],
      [`Link ${FUBAR} to --contrasts`, "contrasts", FUBAR],
    ] as const) {
      if (param === "contrasts") await store.getState().link(param, path);
      pageStore.getState().chooseFile("samplesheets", DEFAULT);
      workspace.setState({ historyNotice: `Undone: ${label}` });
      workspace.setState({ historyNotice: `Redone: ${label}` });
      expect(pageStore.getState().files.samplesheets).toBe(path);
      expect(store.getState().overlay).toEqual({ kind: "row", param, path });
      expect(pageStore.getState().page).toBe("workflow");
    }
  });

  it("F-721 AR-23: redo leaves Add samplesheet and what is typed in it", async () => {
    const { store, workspace, open } = setup();
    await open();
    await store.getState().create("reads", "assets/schema_x.json", "blank");
    pageStore.getState().chooseFile("samplesheets", DEFAULT);
    store.getState().startAdding();
    workspace.setState({
      historyNotice: "Redone: Add samplesheet assets/schema_x.json",
    });
    expect(store.getState().overlay).toEqual({
      kind: "adding",
      path: DEFAULT,
    });
    expect(pageStore.getState().files.samplesheets).toBe(DEFAULT);
  });
});
