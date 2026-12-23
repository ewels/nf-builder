// @vitest-environment jsdom
// The Samplesheets page (F-721, F-720, ADR 0132): its bar in each state and its list.
import type { SamplesheetsView, SchemaView } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
// loaded up front, so the page's lazy imports resolve within a test's ticks
import "../src/schema/link-samplesheet-dialog";
import "../src/schema/samplesheet-form";
import "../src/schema/samplesheet-head";
import "../src/schema/samplesheets-list";
import { samplesheetsStore } from "../src/schema/samplesheets-store";
import { schemaStore } from "../src/schema/schema-store";
import { pageStore } from "../src/shell/page-store";
import { SamplesheetsPage } from "../src/shell/samplesheets-page";
import { rowOf as row, viewOf } from "./samplesheet-fixtures";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = vi.hoisted(() => ({
  revision: 1,
  listing: {} as Record<string, unknown>,
  fails: false,
  applied: [] as unknown[],
}));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({
    samplesheets: async () => {
      if (project.fails) throw new Error("The engine stopped.");
      return { revision: project.revision, view: project.listing };
    },
    schemaView: async () => ({
      revision: project.revision,
      view: {
        status: "ok",
        draft: "2020-12",
        mode: "rows",
        rows: { columns: [] },
        diagnostics: [],
      } as unknown as SchemaView,
    }),
    formAt: async () => ({ ok: false, message: "" }),
  }),
}));
// the form and the editor load lazily and are tested on their own
vi.mock("../src/schema/schema-pane", () => ({
  SchemaPane: ({ path, head }: { path: string; head?: React.ReactNode }) => (
    <section data-schema-form={path}>
      {head}
      <button type="button" key={path} data-add-column>
        Add column
      </button>
    </section>
  ),
}));

const DEFAULT = "assets/schema_input.json";
const FUBAR = "assets/schema_fubar.json";
function listing(over: Partial<SamplesheetsView> = {}): void {
  const view = viewOf({
    params: [{ name: "reads", type: "Path", record: null, linked: null }],
    ...over,
  });
  // the files a listed schema names are in the project
  const files = [
    ...view.linked.flatMap((r) => (r.status === "ok" ? [r.path] : [])),
    ...view.unlinked.map((u) => u.path),
  ].flatMap((path) => (path === null ? [] : [{ path, accepted: true }]));
  project.listing = { ...view, files: [...view.files, ...files] };
}

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
const emptyStore = samplesheetsStore.getState();
beforeEach(() => {
  // jsdom has no modal dialogs
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  listing();
  project.fails = false;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  schemaStore.setState({ tabs: {} });
  samplesheetsStore.setState(emptyStore, true);
  pageStore.getState().reset();
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
/** The project at its next revision, with what the engine now lists. */
async function next(): Promise<void> {
  act(() =>
    canvasStore.setState({
      summary: {
        revision: ++project.revision,
        workflows: [],
        files: [],
      } as never,
    }),
  );
  await settle();
}
async function show(): Promise<void> {
  await next();
  await act(async () => root.render(<SamplesheetsPage />));
  await settle();
}
const text = (selector: string) => host.querySelector(selector)?.textContent;
const all = (selector: string) =>
  [...host.querySelectorAll(selector)].map((e) => e.textContent);
const radios = () => all('.page-bar [role="radio"]');
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
  ) as HTMLButtonElement;
const click = async (name: string) => {
  act(() => button(name).click());
  await settle();
};
const badge = () => host.querySelector(".page-bar .badge");

describe("F-721 samplesheets page bar", () => {
  it("F-720 step 3 F-721 FI-13: with none it says that's fine and offers a form, with no list", async () => {
    await show();
    expect(text("#page-title")).toBe("Samplesheets");
    expect(badge()?.textContent).toBe("None");
    expect(badge()?.className).toContain("badge-neutral");
    expect(host.querySelector(".page-path")).toBeNull();
    expect(text("h3")).toBe("No samplesheets in this pipeline");
    expect(text(".page-missing p")).toBe(
      "That's fine if it doesn't read one. If it does, a schema checks the samplesheet's columns before the run starts.",
    );
    expect(host.querySelector(".page-actions button")).toBeNull();
    expect(host.querySelector("nav")).toBeNull();
    expect(button("Add samplesheet")).toBeDefined();
    expect(button("Cancel")).toBeUndefined();
  });

  it("F-720 step 1 F-721 FI-13: with a linked file it has the path, the status, Add samplesheet and the view modes", async () => {
    listing({ linked: [row("reads", FUBAR)] });
    await show();
    expect(text(".page-path")).toBe(FUBAR);
    expect(badge()?.textContent).toBe("Valid 2020-12");
    expect(button("Add samplesheet").className).toContain("btn-secondary");
    expect(radios()).toEqual(["Form", "Split", "Code"]);
    expect(host.querySelector(`[data-schema-form="${FUBAR}"]`)).not.toBeNull();
    expect(pageStore.getState().files.samplesheets).toBe(FUBAR);
  });

  it("F-721 FI-13: an unlinked file has the same bar", async () => {
    listing({ unlinked: [{ path: DEFAULT, columns: 1 }] });
    await show();
    expect(text(".page-path")).toBe(DEFAULT);
    expect(radios()).toEqual(["Form", "Split", "Code"]);
  });

  it("F-720 step 3 F-721 FI-13: a linked file that isn't there names the param and the path, with no view modes", async () => {
    listing({
      linked: [row("reads", "assets/schema_reads.json", { status: "missing" })],
    });
    await show();
    expect(text(".page-path")).toBe("assets/schema_reads.json");
    expect(badge()?.textContent).toBe("File missing");
    expect(badge()?.className).toContain("badge-warning");
    expect(text("h3:not(nav h3)")).toBe("Samplesheet schema not found");
    expect(text(".page-missing p")).toBe(
      "--reads names assets/schema_reads.json, which isn't in this project.",
    );
    expect(button("Add samplesheet")).toBeDefined();
    expect(radios()).toEqual([]);
    expect(button("Create file").className).toContain("btn-primary");
    expect(button("Unlink").className).toContain("btn-secondary");
    expect(text(".page-hint")).toBe(
      "Adds assets/schema_reads.json. You can undo this.",
    );
  });

  it("F-721 FI-13: a link outside the project has no path and only Unlink", async () => {
    listing({ linked: [row("reads", null, { status: "outside" })] });
    await show();
    expect(host.querySelector(".page-path")).toBeNull();
    expect(badge()?.textContent).toBe("Outside the project");
    expect(text("h3:not(nav h3)")).toBe("This schema is outside the project");
    expect(text(".page-missing p")).toBe(
      "--reads names https://example.org/s.json, which isn't a path in this project, so it can't be opened here.",
    );
    expect(button("Unlink")).toBeDefined();
    expect(radios()).toEqual([]);
  });

  it("F-721 FI-13: Add samplesheet shows the form with no path, badge or actions; Cancel returns with the focus on the button", async () => {
    listing({ linked: [row("genome", FUBAR)] });
    await show();
    await click("Add samplesheet");
    expect(text("h3:not(nav h3)")).toBe("Add a samplesheet");
    expect(document.activeElement?.textContent).toBe("Add a samplesheet");
    expect(host.querySelector(".page-path")).toBeNull();
    expect(badge()).toBeNull();
    expect(host.querySelector(".page-actions")?.textContent ?? "").toBe("");
    // the list stays, with no row current
    expect(host.querySelector("nav")).not.toBeNull();
    expect(host.querySelector("[aria-current]")).toBeNull();
    await click("Cancel");
    expect(text(".page-path")).toBe(FUBAR);
    expect(document.activeElement).toBe(button("Add samplesheet"));
  });

  it("F-721 FI-13: opening a file from elsewhere closes the form", async () => {
    listing({
      linked: [row("reads", FUBAR)],
      unlinked: [{ path: DEFAULT, columns: 1 }],
    });
    await show();
    await click("Add samplesheet");
    act(() => pageStore.getState().openFile("samplesheets", DEFAULT));
    await settle();
    expect(text(".page-path")).toBe(DEFAULT);
  });
});

describe("F-721 samplesheets list", () => {
  it("F-721 step 2 FI-13: linked and unlinked files are in their groups; a row or a file picks it", async () => {
    listing({
      linked: [
        row("reads", FUBAR),
        row("one", "assets/one.json", { columns: 1 }),
        row("gone", "assets/gone.json", { status: "missing" }),
        row("away", null, { status: "outside" }),
        row("bad", "assets/bad.json", { status: "invalid", columns: null }),
      ],
      unlinked: [{ path: DEFAULT, columns: 1 }],
    });
    await show();
    const nav = host.querySelector("nav");
    expect(nav?.getAttribute("aria-label")).toBe("Samplesheet schemas");
    expect(all("nav h3")).toEqual(["Linked to a parameter", "Not linked"]);
    expect(all(".sheet-row-head")).toEqual([
      "--reads4 columns",
      "--one1 column",
      "--goneFile missing",
      "--awayOutside the project",
      "--badNot a samplesheet schema",
    ]);
    expect(all(".sheet-path")[3]).toBe("https://example.org/s.json");
    expect(text("nav [aria-current] .sheet-param")).toBe("--reads");
    expect(text(".sheet-list .sheet-note")).toBe(
      "No parameter uses this file, so a run won't check anything against it.",
    );
    expect(button(`Link… ${DEFAULT}`).className).toContain("btn-sm");
    act(() => (host.querySelector(".sheet-file") as HTMLElement).click());
    await settle();
    expect(text(".page-path")).toBe(DEFAULT);
    expect(text("nav [aria-current]")).toBe(DEFAULT);
    act(() =>
      (host.querySelector('[data-sheet-param="one"]') as HTMLElement).click(),
    );
    await settle();
    expect(text(".page-path")).toBe("assets/one.json");
  });

  it("F-721 FI-13: an empty group isn't shown, and several unlinked files are named as such", async () => {
    listing({
      unlinked: [
        { path: DEFAULT, columns: 1 },
        { path: FUBAR, columns: 1 },
      ],
    });
    await show();
    expect(all("nav h3")).toEqual(["Not linked"]);
    expect(text(".sheet-list .sheet-note")).toBe(
      "No parameter uses these files, so a run won't check anything against them.",
    );
  });
});

describe("F-721 samplesheets page when it can't tell", () => {
  it("F-721 FI-13: a listing that fails says why, not that there are none", async () => {
    project.fails = true;
    await show();
    expect(text('[role="alert"]')).toBe(
      "Couldn't list the samplesheets: The engine stopped.",
    );
    expect(host.textContent).not.toContain("No samplesheets");
  });

  it("F-720 FI-13: with a parameter schema that can't be read it says so, not that there are none, and leads to Params", async () => {
    listing({ schema: "unreadable" });
    await show();
    expect(text("h3")).toBe("The parameter schema can't be read");
    expect(host.textContent).not.toContain("No samplesheets");
    expect(badge()).toBeNull();
    await click("Open Params");
    expect(pageStore.getState().page).toBe("params");
  });

  it("F-720 F-721 FI-13: with an unreadable parameter schema the files are listed as not linked, shown with the Select off", async () => {
    listing({
      schema: "unreadable",
      unlinked: [{ path: DEFAULT, columns: 1 }],
    });
    await show();
    expect(text(".page-path")).toBe(DEFAULT);
    expect(all("nav h3")).toEqual(["Not linked"]);
    expect(text(".sheet-list .sheet-note")).toBe(
      "The parameter schema can't be read, so which parameter uses these files isn't known.",
    );
    expect(
      host.querySelector(`[data-schema-form="${DEFAULT}"]`),
    ).not.toBeNull();
    expect(
      host.querySelector<HTMLButtonElement>(".sheet-head .select-trigger")
        ?.disabled,
    ).toBe(true);
  });

  it("F-720 QA-11 ADR-0132: when the sheet shown goes and another takes its place, the focus goes to the title", async () => {
    pageStore.getState().openFile("samplesheets", "assets/schema_a.json");
    listing({
      unlinked: [
        { path: "assets/schema_a.json", columns: 1 },
        { path: DEFAULT, columns: 1 },
      ],
    });
    await show();
    (host.querySelector("[data-add-column]") as HTMLButtonElement).focus();
    listing({ unlinked: [{ path: DEFAULT, columns: 1 }] });
    await next();
    expect(text(".page-path")).toBe(DEFAULT);
    expect(document.activeElement?.id).toBe("page-title");
  });
});

describe("F-721 samplesheets page: the same file opened again", () => {
  const same = () =>
    act(() => pageStore.getState().openFile("samplesheets", FUBAR));

  it("F-721 FI-13 ADR-0131: it closes Add samplesheet", async () => {
    listing({ linked: [row("reads", FUBAR)] });
    await show();
    await click("Add samplesheet");
    same();
    await settle();
    expect(host.textContent).not.toContain("Add a samplesheet");
    expect(text(".page-path")).toBe(FUBAR);
  });

  it("F-721 FI-13 ADR-0131: it closes a link outside the project", async () => {
    listing({
      linked: [row("genome", null, { status: "outside" }), row("reads", FUBAR)],
    });
    await show();
    act(() =>
      (host.querySelector('[data-sheet-param="reads"]') as HTMLElement).click(),
    );
    act(() =>
      (
        host.querySelector('[data-sheet-param="genome"]') as HTMLElement
      ).click(),
    );
    await settle();
    expect(text("h3:not(nav h3)")).toBe("This schema is outside the project");
    same();
    await settle();
    expect(text(".page-path")).toBe(FUBAR);
  });

  it("F-721 FI-13 ADR-0131: after a visit to Workflow too", async () => {
    listing({ linked: [row("reads", FUBAR)] });
    await show();
    await click("Add samplesheet");
    act(() => root.render(<span />));
    act(() => pageStore.getState().open("workflow"));
    same();
    await act(async () => root.render(<SamplesheetsPage />));
    await settle();
    expect(text(".page-path")).toBe(FUBAR);
  });
});

describe("F-721 samplesheets page: a schema a module keeps, and refusals", () => {
  const KEPT = "pipelines/greet/assets/s.json";
  const refused = vi.fn(async () => ({
    ok: false as const,
    message: "Refused. Nothing was changed.",
  }));
  const alert = () => text('[role="alert"]');

  it("F-721 FI-13: a samplesheet schema that is listed only while linked doesn't read as a wrong one", async () => {
    listing({
      linked: [row("reads", FUBAR)],
      files: [{ path: KEPT, accepted: true }],
    });
    pageStore.getState().openFile("samplesheets", KEPT);
    await show();
    expect(host.textContent).not.toContain("isn't a samplesheet schema");
    expect(text(".sheet-head .sheet-note")).toBe(
      "This file belongs to a registry module or an included pipeline, so it's listed only while a parameter uses it.",
    );
    expect(
      host.querySelector<HTMLButtonElement>(".sheet-head .select-trigger")
        ?.disabled,
    ).toBe(false);
    expect(badge()).toBeNull();
  });

  it("F-721 QA-11: a refused Unlink says why on the page, once, until another file is picked", async () => {
    listing({
      linked: [row("reads", FUBAR), row("genome", "assets/g.json")],
    });
    samplesheetsStore.setState({ unlink: refused as never });
    await show();
    await click(`Unlink ${FUBAR} from --reads`);
    expect(alert()).toBe("Refused. Nothing was changed.");
    expect(text('[role="status"]')).toBe("");
    act(() =>
      (
        host.querySelector('[data-sheet-param="genome"]') as HTMLElement
      ).click(),
    );
    await settle();
    expect(alert()).toBeUndefined();
    act(() =>
      (host.querySelector('[data-sheet-param="reads"]') as HTMLElement).click(),
    );
    await settle();
    expect(alert()).toBeUndefined();
  });

  it("F-721 QA-11: the next action, Link… too, drops the refusal", async () => {
    listing({
      linked: [row("reads", FUBAR)],
      unlinked: [{ path: DEFAULT, columns: 1 }],
    });
    samplesheetsStore.setState({ unlink: refused as never });
    await show();
    await click(`Unlink ${FUBAR} from --reads`);
    await click(`Link… ${DEFAULT}`);
    expect(host.querySelector(".sheet-head [role=alert]")).toBeNull();
  });

  it.each([
    ["outside", row("reads", null, { status: "outside" })],
    ["missing", row("reads", "assets/gone.json", { status: "missing" })],
  ])(
    "F-721 QA-11: a refused Unlink on the %s page says why there",
    async (_, r) => {
      listing({ linked: [r] });
      samplesheetsStore.setState({ unlink: refused as never });
      await show();
      await click("Unlink");
      expect(text(".page-missing [role=alert]")).toBe(
        "Refused. Nothing was changed.",
      );
    },
  );
});
