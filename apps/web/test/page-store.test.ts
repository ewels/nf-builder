import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readOnlyStore } from "../src/read-only/read-only-store";
import {
  currentPage,
  onWorkflowPage,
  pageStore,
  revealOnPage,
  shownPath,
  showWorkflow,
} from "../src/shell/page-store";

afterEach(() => {
  readOnlyStore.setState({ readOnly: false });
  pageStore.getState().reset();
});

describe("page store", () => {
  it("F-719 step 1 ADR-0131: opening a page makes it current and asks for focus once", () => {
    expect(currentPage()).toBe("workflow");
    pageStore.getState().open("workflow");
    expect(pageStore.getState().focusPending).toBe(false);
    pageStore.getState().open("settings");
    expect(currentPage()).toBe("settings");
    expect(onWorkflowPage()).toBe(false);
    expect(pageStore.getState().focusPending).toBe(true);
    pageStore.getState().clearFocus();
    // opening the current page again is a no-op
    pageStore.getState().open("settings");
    expect(pageStore.getState().focusPending).toBe(false);
    showWorkflow();
    expect(currentPage()).toBe("workflow");
    expect(onWorkflowPage()).toBe(true);
    pageStore.getState().open("params");
    pageStore.getState().reset();
    expect(currentPage()).toBe("workflow");
    expect(pageStore.getState().focusPending).toBe(false);
  });

  it("F-719 step 5 UX-04: read-only reports Workflow and widening restores the page", () => {
    pageStore.getState().open("config");
    readOnlyStore.setState({ readOnly: true });
    expect(currentPage()).toBe("workflow");
    expect(onWorkflowPage()).toBe(true);
    readOnlyStore.setState({ readOnly: false });
    expect(currentPage()).toBe("config");
  });
});

describe("page store files and modes", () => {
  const state = () => pageStore.getState();

  it("F-720 ADR-0132: openFile picks the page and its file, and asks for focus when either changes", () => {
    state().openFile("config", "conf/base.config");
    expect(currentPage()).toBe("config");
    expect(shownPath()).toBe("conf/base.config");
    expect(state().focusPending).toBe(true);
    state().clearFocus();
    state().openFile("config", "conf/base.config");
    expect(state().focusPending).toBe(false);
    state().openFile("config", "nextflow.config");
    expect(state().focusPending).toBe(true);
    state().clearFocus();
    state().openFile("params", "nextflow_schema.json");
    expect(shownPath()).toBe("nextflow_schema.json");
    expect(state().focusPending).toBe(true);
    // the Config page keeps its chosen file
    state().open("config");
    expect(shownPath()).toBe("nextflow.config");
  });

  it("F-720 ADR-0132: each page shows its file; Config falls back to the root file", () => {
    expect(shownPath()).toBeNull();
    state().open("config");
    expect(shownPath()).toBe("nextflow.config");
    state().open("metro");
    expect(shownPath()).toBe("assets/metro_map.mmd");
    state().open("samplesheets");
    expect(shownPath()).toBeNull();
    state().openFile("samplesheets", "assets/schema_input.json");
    expect(shownPath()).toBe("assets/schema_input.json");
    state().open("docs");
    expect(shownPath()).toBeNull();
  });

  it("F-721 ADR-0131: every openFile is counted, the same file too; chooseFile isn't", () => {
    const before = state().opens;
    state().openFile("samplesheets", "a.json");
    state().openFile("samplesheets", "a.json");
    expect(state().opens).toBe(before + 2);
    state().chooseFile("samplesheets", "b.json");
    expect(state().opens).toBe(before + 2);
  });

  it("F-720 ADR-0132: chooseFile changes the page's file and leaves the focus", () => {
    state().open("config");
    state().clearFocus();
    state().chooseFile("config", "conf/base.config");
    expect(shownPath()).toBe("conf/base.config");
    expect(state().focusPending).toBe(false);
  });

  it("F-720 UX-04: while read-only openFile records the page and never asks for focus", () => {
    readOnlyStore.setState({ readOnly: true });
    state().openFile("config", "conf/base.config");
    expect(state().focusPending).toBe(false);
    expect(shownPath()).toBeNull();
    readOnlyStore.setState({ readOnly: false });
    expect(shownPath()).toBe("conf/base.config");
    expect(state().focusPending).toBe(false);
  });

  it("F-720 UX-27 ADR-0127: a mode is kept per file and reset clears files and modes", () => {
    state().openFile("config", "conf/base.config");
    state().setMode("conf/base.config", "code");
    state().setMode("nextflow.config", "split");
    expect(state().modes).toEqual({
      "conf/base.config": "code",
      "nextflow.config": "split",
    });
    state().reset();
    expect(state().modes).toEqual({});
    expect(state().files).toEqual({
      config: null,
      samplesheets: null,
      metro: null,
    });
  });

  it("F-720 F-303: follow moves a chosen file and its mode with it, folders included, and drops deleted ones", () => {
    state().openFile("config", "conf/base.config");
    state().openFile("samplesheets", "assets/schema_input.json");
    state().setMode("conf/base.config", "code");
    state().setMode("assets/schema_input.json", "split");
    state().follow([{ from: "conf", to: "config" }], new Set());
    expect(state().files.config).toBe("config/base.config");
    expect(state().modes["config/base.config"]).toBe("code");
    expect(state().modes["conf/base.config"]).toBeUndefined();
    state().follow([], new Set(["assets/schema_input.json"]));
    expect(state().files.samplesheets).toBeNull();
    expect(state().modes["assets/schema_input.json"]).toBeUndefined();
    // a config file renamed to something else is no longer the Config page's
    state().follow(
      [{ from: "config/base.config", to: "config/base.txt" }],
      new Set(),
    );
    expect(state().files.config).toBeNull();
  });

  it("F-720 F-303: a moved file's old path is among the deleted ones, and it still follows", () => {
    state().openFile("samplesheets", "assets/schema_input.json");
    state().setMode("assets/schema_input.json", "code");
    state().follow(
      [{ from: "assets/schema_input.json", to: "data/schema_input.json" }],
      new Set(["assets/schema_input.json"]),
    );
    expect(state().files.samplesheets).toBe("data/schema_input.json");
    expect(state().modes).toEqual({ "data/schema_input.json": "code" });
  });

  it("F-720 UX-03: revealOnPage stays on the page that shows the file and turns Form into Split", () => {
    expect(revealOnPage("nextflow.config")).toBe(false);
    state().open("config");
    expect(revealOnPage("main.nf")).toBe(false);
    expect(revealOnPage("nextflow.config")).toBe(true);
    expect(state().modes["nextflow.config"]).toBe("split");
    state().setMode("nextflow.config", "graph");
    revealOnPage("nextflow.config");
    expect(state().modes["nextflow.config"]).toBe("split");
    state().setMode("nextflow.config", "code");
    expect(revealOnPage("nextflow.config")).toBe(true);
    expect(state().modes["nextflow.config"]).toBe("code");
    readOnlyStore.setState({ readOnly: true });
    expect(revealOnPage("nextflow.config")).toBe(false);
  });
});

describe("F-724 the Metro map page's file", () => {
  it("F-724 UX-16: opening another map while the page shows one switches to it and takes the focus", () => {
    pageStore.getState().reset();
    pageStore.getState().open("metro");
    pageStore.getState().clearFocus();
    expect(shownPath()).toBe("assets/metro_map.mmd");
    pageStore.getState().openFile("metro", "docs/flow.mmd");
    expect(shownPath()).toBe("docs/flow.mmd");
    expect(pageStore.getState().focusPending).toBe(true);
    pageStore
      .getState()
      .follow(
        [{ from: "docs/flow.mmd", to: "docs/b.mmd" }],
        new Set(["docs/flow.mmd"]),
      );
    expect(shownPath()).toBe("docs/b.mmd");
    pageStore.getState().follow([], new Set(["docs/b.mmd"]));
    expect(shownPath()).toBe("assets/metro_map.mmd");
    pageStore.getState().reset();
  });
});

describe("F-727 page store holds", () => {
  const state = () => pageStore.getState();
  const MAP = "assets/metro_map.mmd";
  let release: () => void = () => {};
  let busy = false;
  let off: () => void = () => {};
  const leave = () =>
    busy
      ? new Promise<void>((resolve) => {
          release = resolve;
        })
      : null;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    state().open("metro");
    busy = false;
    off = state().hold(leave);
  });
  afterEach(() => off());

  it("F-727: with nothing to wait for, every switch is at once", () => {
    state().setMode(MAP, "code");
    expect(state().modes[MAP]).toBe("code");
    state().chooseFile("metro", "docs/flow.mmd");
    expect(state().files.metro).toBe("docs/flow.mmd");
    state().openFile("params", "nextflow_schema.json");
    expect(state().page).toBe("params");
    state().open("config");
    expect(state().page).toBe("config");
    expect(state().settled()).toBeNull();
  });

  it("F-727: another page, another file and Code of the shown file wait for the hold", async () => {
    busy = true;
    state().open("config");
    expect(state().page).toBe("metro");
    let done = false;
    void state()
      .settled()
      ?.then(() => {
        done = true;
      });
    release();
    await settle();
    expect(state().page).toBe("config");
    expect(state().focusPending).toBe(true);
    expect(done).toBe(true);

    busy = false;
    state().open("metro");
    busy = true;
    state().chooseFile("metro", "docs/flow.mmd");
    expect(state().files.metro).toBeNull();
    release();
    await settle();
    expect(state().files.metro).toBe("docs/flow.mmd");

    state().setMode("docs/flow.mmd", "code");
    expect(state().modes["docs/flow.mmd"]).toBeUndefined();
    release();
    await settle();
    expect(state().modes["docs/flow.mmd"]).toBe("code");

    const opens = state().opens;
    state().openFile("params", "nextflow_schema.json");
    expect([state().page, state().opens]).toEqual(["metro", opens]);
    release();
    await settle();
    expect([state().page, state().opens]).toEqual(["params", opens + 1]);
  });

  it("F-727: what leaves the shown file in place doesn't wait", () => {
    busy = true;
    state().setMode(MAP, "split");
    expect(state().modes[MAP]).toBe("split");
    state().setMode("main.nf", "code");
    expect(state().modes["main.nf"]).toBe("code");
    state().chooseFile("config", "conf/base.config");
    expect(state().files.config).toBe("conf/base.config");
    expect(state().settled()).toBeNull();
  });

  it("F-727: a later switch replaces a waiting one, and staying drops it", async () => {
    busy = true;
    state().open("config");
    const first = release;
    state().open("settings");
    first();
    await settle();
    expect(state().page).toBe("metro");
    release();
    await settle();
    expect(state().page).toBe("settings");

    busy = false;
    state().open("metro");
    busy = true;
    state().open("config");
    state().open("metro");
    expect(state().settled()).toBeNull();
    release();
    await settle();
    expect(state().page).toBe("metro");
  });

  it("F-727: a project change drops a waiting switch, and a rejected wait still switches", async () => {
    busy = true;
    state().open("config");
    state().reset();
    expect(state().settled()).toBeNull();
    release();
    await settle();
    expect(state().page).toBe("workflow");

    off();
    off = state().hold(() => Promise.reject(new Error("gone")));
    state().open("config");
    await settle();
    expect(state().page).toBe("config");
    off();
    state().open("metro");
    expect(state().page).toBe("metro");
  });
});
