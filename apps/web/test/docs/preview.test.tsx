// @vitest-environment jsdom
// F-726 task 6: the Docs site page as a preview (UX-80, UX-82, FI-43, FI-45).
import type {
  DocsDeclaration,
  DocsField,
  DocsPublishingPreview,
  DocsTarget,
  DocsView,
} from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../../src/canvas/canvas-store";
import { docsStore } from "../../src/docs/docs-store";
import { projectStore } from "../../src/project/project-store";
import { ProjectPage } from "../../src/shell/project-page";
import { box } from "./support";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({
  view: null as unknown,
  plan: null as unknown,
  revision: 1,
  files: new Map<string, string>(),
}));
vi.mock("../../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../../src/engine/engine-client")>()),
  getEngine: () => ({
    docsPublishingPreview: async () => engine.plan,
    docsView: async () => ({ revision: engine.revision, view: engine.view }),
    readFile: async (path: string) => engine.files.get(path) ?? null,
  }),
}));

const WORKFLOW = ".github/workflows/docs.yml";

const field = (
  target: DocsTarget,
  text: string,
  more: Partial<DocsField> = {},
): DocsField => ({
  target,
  text,
  place: { path: "main.nf", range: { start: 0, end: 1 } },
  onSite: true,
  locked: null,
  ...more,
});

function declaration(
  kind: DocsDeclaration["kind"],
  name: string | null,
  more: Partial<DocsDeclaration> = {},
): DocsDeclaration {
  const path = `modules/${name ?? "entry"}.nf`;
  const target = (f: Extract<DocsTarget, { kind: "declaration" }>["field"]) =>
    ({
      kind: "declaration",
      path,
      declaration: kind,
      name,
      field: f,
    }) as const;
  return {
    kind,
    name,
    place: { path, line: 11, range: { start: 3, end: 9 } },
    registry: false,
    duplicate: false,
    meta: null,
    description: field(target({ kind: "description" }), `About ${name}.`),
    inputs: [
      {
        name: "id",
        type: "val",
        field: field(target({ kind: "param", name: "id" }), "The id.", {
          onSite: false,
        }),
      },
      { name: "stageAs", type: "", field: null },
    ],
    outputs: [],
    ...more,
  };
}

const VIEW: DocsView = {
  heading: "Demo",
  title: field({ kind: "schema", field: "title" }, "Demo parameters"),
  description: field({ kind: "schema", field: "description" }, "Does things."),
  readme: "README.md",
  schema: "ok",
  groups: [],
  workflows: [],
  processes: [declaration("process", "FASTQC")],
  functions: [],
};

const PLAN = {
  revision: 1,
  creates: [],
  readme: false,
  kept: [],
} satisfies Partial<DocsPublishingPreview> & { revision: number };

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
const addDocsPublishing = projectStore().getState().addDocsPublishing;
let session = 100;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  engine.view = VIEW;
  engine.plan = PLAN;
  engine.files = new Map([["README.md", "# Demo\n\nHello.\n"]]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  projectStore().setState({ addDocsPublishing });
  docsStore.setState({ nav: { page: "overview" } });
});

async function show(paths: string[] = [WORKFLOW, "README.md"]) {
  // another project for each case, so the store pulls again
  act(() =>
    canvasStore.setState({
      session: ++session,
      summary: {
        revision: engine.revision,
        files: paths.map((path) => ({ path })),
      } as never,
    }),
  );
  await act(async () => root.render(<ProjectPage page="docs" />));
  await settle(() =>
    paths.includes(WORKFLOW)
      ? docsStore.getState().result !== null && nav() !== null
      : host.querySelector(".page-missing h3") !== null,
  );
}
async function settle(done: () => boolean) {
  await vi.waitFor(async () => {
    await act(async () => undefined);
    if (!done()) throw new Error("not yet");
  });
}
const nav = () => host.querySelector('nav[aria-label="Documentation"]');
const navButtons = () =>
  [...(nav()?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
async function open(name: string) {
  await act(async () => button(name)?.click());
  await settle(() => !host.textContent?.includes("Loading…"));
}

describe("F-726 docs site preview", () => {
  it("F-726 UX-80: the list shows only what the site has, then Usage, Output and Publishing", async () => {
    await show();
    expect(navButtons()).toEqual([
      "Overview",
      "Processes",
      "Usage",
      "Output",
      "Publishing",
    ]);
    expect(nav()?.textContent).toContain("In the repository, not on the site");
    expect(nav()?.querySelector('[aria-current="true"]')?.textContent).toBe(
      "Overview",
    );
    await settle(() => host.querySelector('[aria-label="README"]') !== null);
    expect(box("Pipeline title").textContent).toBe("Demo parameters");
    await open("Processes");
    expect(navButtons()).toEqual([
      "Overview",
      "Processes",
      "FASTQC",
      "Usage",
      "Output",
      "Publishing",
    ]);
    await open("Usage");
    expect(host.textContent).toContain(
      "nf-docs doesn't publish this page yet. It is in the repository only.",
    );
    expect(host.textContent).toContain("docs/usage.md isn't in the project.");
    expect(button("Open Publishing")).toBeDefined();
  });

  it("F-726 UX-80: without docs.yml the page is as before", async () => {
    engine.plan = { ...PLAN, creates: [WORKFLOW] };
    await show(["README.md"]);
    expect(nav()).toBeNull();
    expect(host.textContent).toContain("Publish a documentation site");
    expect(host.querySelector(".badge")?.textContent).toBe("Not created yet");
  });

  it("F-726 FI-43: missing files are added from Publishing", async () => {
    engine.plan = { ...PLAN, creates: ["docs/output.md"] };
    const add = vi.fn(async () => undefined);
    projectStore().setState({ addDocsPublishing: add });
    await show();
    await settle(() => button("Publishing1 missing") !== undefined);
    await open("Publishing1 missing");
    expect(host.textContent).toContain("Turn on GitHub Pages once");
    await act(async () => button("Add 1 file")?.click());
    expect(add).toHaveBeenCalledTimes(1);
  });

  it("F-726 UX-82: a source link names the file and the line", async () => {
    await show();
    await open("Processes");
    expect(host.textContent).toContain("Defined in modules/FASTQC.nf:11");
  });

  it("F-726 UX-82: text the site leaves out is marked and editable", async () => {
    await show();
    await open("Processes");
    const markers = [...host.querySelectorAll(".docs-marker")];
    expect(markers.map((m) => m.textContent)).toEqual(["Not on the site"]);
    expect(
      box("Description of FASTQC input id").getAttribute("contenteditable"),
    ).toBe("true");
    const rows = [...host.querySelectorAll("tbody tr")];
    expect(rows[1]?.querySelector('[role="textbox"]')).toBeNull();
    expect(rows[1]?.textContent).toContain("–");
  });

  it("F-726 UX-82: the README says what the site leaves out", async () => {
    await show();
    await settle(
      () =>
        host.textContent?.includes(
          "The site leaves out the title and badges.",
        ) === true,
    );
    await act(async () => root.render(null));
    engine.files.set("README.md", "No heading.\n");
    await show();
    await settle(
      () =>
        host.textContent?.includes(
          "The site leaves out this README because it has no level 1 heading (a line starting with #).",
        ) === true,
    );
  });

  it("F-726 UX-81: a field far from view is rendered text until it takes the focus", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    await show();
    await open("Processes");
    const stand = box("Description of FASTQC");
    expect(stand.getAttribute("contenteditable")).toBeNull();
    expect(stand.textContent?.trim()).toBe("About FASTQC.");
    await act(async () => stand.focus());
    expect(box("Description of FASTQC").getAttribute("contenteditable")).toBe(
      "true",
    );
    expect(document.activeElement).toBe(box("Description of FASTQC"));
    vi.unstubAllGlobals();
  });

  it("F-726 FI-45: a registry module is read-only and says why", async () => {
    const why = "This is a registry module, so its text is read-only.";
    const d = declaration("process", "FASTQC");
    engine.view = {
      ...VIEW,
      processes: [
        {
          ...d,
          registry: true,
          description: { ...d.description, locked: why },
        },
      ],
    };
    await show();
    await open("Processes");
    expect(host.textContent).toContain(why);
    expect(box("Description of FASTQC").getAttribute("aria-readonly")).toBe(
      "true",
    );
  });
});
