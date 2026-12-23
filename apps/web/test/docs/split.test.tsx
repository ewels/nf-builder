// @vitest-environment jsdom
// F-726, UX-85: the Docs site page's Split view, whose code follows the edits and can be typed in.
import type { DocsField, DocsView, EditCommand } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../../src/canvas/canvas-store";
import { CodePane } from "../../src/code/code-pane";
import { docsStore } from "../../src/docs/docs-store";
import { pageStore } from "../../src/shell/page-store";
import { ProjectPage } from "../../src/shell/project-page";
import { editors } from "./fake-monaco";
import { box, focus, settle, type } from "./support";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({
  revision: 1,
  files: new Map<string, string>(),
  view: (): unknown => null,
  monacoLoaded: false,
}));
vi.mock("../../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../../src/engine/engine-client")>()),
  getEngine: () => ({
    docsPublishingPreview: async () => ({
      revision: engine.revision,
      creates: [],
      readme: false,
      kept: [],
    }),
    docsView: async () => ({
      revision: engine.revision,
      view: engine.view(),
    }),
    readFile: async (path: string) => engine.files.get(path) ?? null,
  }),
}));
vi.mock("../../src/code/monaco", async () => {
  engine.monacoLoaded = true;
  return await import("./fake-monaco");
});
vi.mock("../../src/code/languages", () => ({
  codeEditorLook: () => ({}),
  registerLanguage: async () => {},
}));

const NF = "/**\n * Runs it.\n */\nprocess FASTQC {\n}\n";
const SCHEMA = '{\n  "title": "Demo"\n}\n';
const README = "# Demo\n\nHello.\n\nBye.\n";

const span = (path: string, text: string, part: string) => {
  const start = text.indexOf(part);
  return { path, range: { start, end: start + part.length } };
};

/** The view the fake engine gives for its files. */
function view(): DocsView {
  const nf = engine.files.get("fastqc.nf") as string;
  const comment = nf.slice(0, nf.indexOf("*/") + 2);
  const description: DocsField = {
    target: {
      kind: "declaration",
      path: "fastqc.nf",
      declaration: "process",
      name: "FASTQC",
      field: { kind: "description" },
    },
    text: (/ \* (.*)\n/.exec(comment)?.[1] ?? "").trim(),
    place: span("fastqc.nf", nf, comment),
    onSite: true,
    locked: null,
  };
  return {
    heading: "Demo",
    title: {
      target: { kind: "schema", field: "title" },
      text: "Demo",
      place: span("nextflow_schema.json", SCHEMA, '"title": "Demo"'),
      onSite: true,
      locked: null,
    },
    description: {
      target: { kind: "schema", field: "description" },
      text: "",
      place: span("nextflow_schema.json", SCHEMA, "{"),
      onSite: true,
      locked: null,
    },
    readme: "README.md",
    schema: "ok",
    groups: [],
    workflows: [],
    functions: [],
    processes: [
      {
        kind: "process",
        name: "FASTQC",
        place: {
          path: "fastqc.nf",
          line: 4,
          range: span("fastqc.nf", nf, "process FASTQC {\n}").range,
        },
        registry: false,
        duplicate: false,
        meta: null,
        description,
        inputs: [],
        outputs: [],
      },
    ],
  };
}

let root: Root;
let host: HTMLElement;
let sent: EditCommand[];
let openPath: ReturnType<typeof vi.fn>;
let session = 200;
const initial = canvasStore.getState();

/** What a change does to the canvas store. */
function changed(path: string) {
  engine.revision += 1;
  const { summary } = canvasStore.getState();
  canvasStore.setState({
    summary: { ...summary, revision: engine.revision } as never,
    lastChange: { paths: [path], revision: engine.revision },
  });
}

beforeEach(() => {
  window.matchMedia ??= (() => ({ matches: false })) as never;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  sent = [];
  editors.length = 0;
  engine.view = view;
  engine.files = new Map([
    ["README.md", README],
    ["nextflow_schema.json", SCHEMA],
    ["fastqc.nf", NF],
  ]);
  openPath = vi.fn(async () => "page" as const);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  pageStore.getState().reset();
  docsStore.setState({ nav: { page: "overview" }, at: null });
});

async function show() {
  act(() =>
    canvasStore.setState({
      session: ++session,
      openPath: openPath as never,
      apply: vi.fn(async (command: EditCommand) => {
        sent.push(command);
        if (command.kind === "replaceFileText") {
          engine.files.set(command.path, command.text);
          changed(command.path);
        }
        if (command.kind === "editDocs") {
          engine.files.set(
            "fastqc.nf",
            `/**\n * ${command.text}\n */\nprocess FASTQC {\n}\n`,
          );
          changed("fastqc.nf");
        }
        return { ok: true, revision: engine.revision } as never;
      }),
      summary: {
        revision: engine.revision,
        files: [".github/workflows/docs.yml", "README.md"].map((path) => ({
          path,
        })),
      } as never,
    }),
  );
  await act(async () => root.render(<ProjectPage page="docs" />));
  await settle(() => !!host.querySelector('[aria-label="README"]'));
}
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const radio = (name: string) =>
  host.querySelector<HTMLButtonElement>(
    `.view-mode-toggle [id="view-mode-${name}"]`,
  );
/** The code editor on show, once there is one. */
const code = () => editors.filter((e) => !e.disposed).at(-1);
const marked = () =>
  code()
    ?.marks.flat()
    .map((r) => `${r.startLineNumber}-${r.endLineNumber}`);
const showsCode = (path: string) =>
  settle(() => code()?.label === `Code of ${path}`);
async function split() {
  await show();
  await act(async () => radio("split")?.click());
  await showsCode("README.md");
}

describe("F-726 docs site Split", () => {
  // first, so that nothing has loaded Monaco yet
  it("F-726 UX-85: Preview loads no code editor", async () => {
    await show();
    await settle(() => radio("preview") !== null);
    expect(radio("preview")?.getAttribute("aria-checked")).toBe("true");
    expect(radio("code")).toBeNull();
    expect(host.querySelector(".code-pane")).toBeNull();
    focus("README");
    expect(engine.monacoLoaded).toBe(false);
  });

  it("F-726 UX-85: a remembered Code mode is Split, S and G switch, and Publishing has no toggle", async () => {
    act(() => canvasStore.getState().rememberMode("code"));
    await show();
    await settle(() => radio("split")?.getAttribute("aria-checked") === "true");
    const press = (key: string) =>
      act(async () => {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      });
    await press("g");
    expect(radio("preview")?.getAttribute("aria-checked")).toBe("true");
    await press("s");
    expect(radio("split")?.getAttribute("aria-checked")).toBe("true");
    await act(async () => button("Publishing")?.click());
    expect(radio("split")).toBeNull();
    expect(host.querySelector(".code-pane")).toBeNull();
  });

  it("F-726 UX-85: Split shows the file of the focused field and highlights its place", async () => {
    await split();
    expect(marked()).toEqual([]);
    focus("Pipeline title");
    await showsCode("nextflow_schema.json");
    await settle(() => marked()?.[0] === "2-2");
    expect(document.activeElement).toBe(box("Pipeline title"));
    focus("README");
    await showsCode("README.md");
    // the block the cursor is in
    await settle(() => marked()?.[0] === "1-1");
    await act(async () => button("Processes")?.click());
    await showsCode("fastqc.nf");
    await act(async () => button("FASTQC")?.click());
    await settle(() => marked()?.[0] === "1-3");
    focus("Description of FASTQC");
    expect(marked()).toEqual(["1-3"]);
    expect(document.activeElement).toBe(box("Description of FASTQC"));
  });

  it("F-726 UX-85: the page bar names the file on show", async () => {
    const named = () => host.querySelector(".page-path")?.textContent;
    await show();
    await settle(() => named() === "README.md");
    await act(async () => button("Processes")?.click());
    expect(named()).toBe("fastqc.nf");
    await act(async () => button("Parameters")?.click());
    await act(async () => button("Overview")?.click());
    // Preview names the section's source, whatever field is used; Split the code's file
    focus("Pipeline title");
    expect(named()).toBe("README.md");
    await act(async () => radio("split")?.click());
    focus("Pipeline title");
    await settle(() => named() === "nextflow_schema.json");
    await act(async () => button("Publishing")?.click());
    expect(named()).toBe(".github/workflows/docs.yml");
  });

  it("F-726 UX-85: the code beside the preview wraps long lines", async () => {
    await split();
    await act(async () => button("Processes")?.click());
    await showsCode("fastqc.nf");
    expect(code()?.wordWrap).toBe("on");
  });

  it("F-726 UX-85: an edit shows in the code without moving the focus", async () => {
    await split();
    await act(async () => button("Processes")?.click());
    await showsCode("fastqc.nf");
    type(focus("Description of FASTQC"), " Twice.");
    await settle(
      () => code()?.model.getValue().includes("Runs it. Twice.") === true,
    );
    expect(marked()).toEqual(["1-3"]);
    expect(document.activeElement).toBe(box("Description of FASTQC"));
  });

  it("F-726 UX-85: typing in the code changes the preview", async () => {
    await split();
    act(() => code()?.model.setValue("# Demo\n\nFrom code.\n\nBye.\n"));
    await settle(
      () => box("README").textContent?.includes("From code.") === true,
    );
    expect(sent).toEqual([
      {
        kind: "replaceFileText",
        path: "README.md",
        text: "# Demo\n\nFrom code.\n\nBye.\n",
      },
    ]);
  });

  it("F-726 UX-85: the highlight of a Markdown block follows what is typed in the code", async () => {
    await split();
    focus("README");
    await settle(() => marked()?.[0] === "1-1");
    act(() => box("README").blur());
    act(() => code()?.model.setValue(`New.\n\n${README}`));
    await settle(() => box("README").textContent?.includes("New.") === true);
    await settle(() => marked()?.[0] === "3-3");
  });

  it("F-726 UX-85: a field and the code writing one file lose nothing", async () => {
    await split();
    const readme = focus("README");
    type(readme, " Field.");
    // the code takes over: the field is sent at once, and the code has it
    act(() => box("README").blur());
    await settle(() => sent.length === 1);
    await settle(() => code()?.model.getValue().includes("Field.") === true);
    // the code has an unsent edit when the field's next one lands, and the other way round
    type(focus("README"), " Again.");
    const editor = code()?.model;
    act(() =>
      editor?.setValue(editor.getValue().replace("Hello.", "Hello, code.")),
    );
    await settle(() => {
      const text = engine.files.get("README.md") as string;
      return text.includes("Hello, code.") && text.includes("Field. Again.");
    });
    await settle(() => box("README").textContent?.includes("code.") === true);
    expect(code()?.model.getValue()).toBe(engine.files.get("README.md"));
  });

  it("F-726 UX-85: Defined in opens Split at that place on this page", async () => {
    await show();
    await act(async () => button("Processes")?.click());
    await settle(() => button("fastqc.nf:4") !== undefined);
    await act(async () => button("fastqc.nf:4")?.click());
    await showsCode("fastqc.nf");
    await settle(() => marked()?.[0] === "4-5");
    expect(radio("split")?.getAttribute("aria-checked")).toBe("true");
    expect(openPath).not.toHaveBeenCalled();
  });
});

describe("F-726 a code pane beside no editors", () => {
  it("F-726 UX-85: without a mark it doesn't wrap, and unsent text isn't merged", async () => {
    window.matchMedia ??= (() => ({ matches: false })) as never;
    act(() => canvasStore.setState({ session: ++session }));
    await act(async () => root.render(<CodePane path="fastqc.nf" />));
    await showsCode("fastqc.nf");
    expect(code()?.wordWrap).toBe("off");
    const typed = `${NF}// mine\n`;
    act(() => code()?.model.setValue(typed));
    engine.files.set("fastqc.nf", NF.replace("Runs it.", "Runs that."));
    await act(async () => changed("fastqc.nf"));
    await act(async () => undefined);
    expect(code()?.model.getValue()).toBe(typed);
  });
});
