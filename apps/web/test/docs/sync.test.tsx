// @vitest-environment jsdom
// F-726 task 5: how the docs editors save (UX-83, FI-45, AR-30).
import type { DocsField, EditCommand } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../../src/canvas/canvas-store";
import { clearDrafts, draftCount } from "../../src/code/draft-registry";
import { docsStore, useDocs } from "../../src/docs/docs-store";
import { FieldEditor } from "../../src/docs/field-editor";
import { FileEditor } from "../../src/docs/file-editor";
import { blur, box, focus, type } from "./support";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({
  files: new Map<string, string>(),
  /** While set, reads wait for it. */
  held: null as Promise<void> | null,
}));
vi.mock("../../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../../src/engine/engine-client")>()),
  getEngine: () => ({
    readFile: async (path: string) => {
      await engine.held;
      return engine.files.get(path) ?? null;
    },
  }),
}));

const NAME = "Description of FASTQC";
const field = (text: string): DocsField => ({
  target: {
    kind: "declaration",
    path: "modules/fastqc.nf",
    declaration: "process",
    name: "FASTQC",
    field: { kind: "description" },
  },
  text,
  place: { path: "modules/fastqc.nf", range: { start: 0, end: 1 } },
  onSite: true,
  locked: null,
});

interface Sent {
  readonly command: EditCommand;
  readonly group: string | undefined;
}

let root: Root;
let host: HTMLElement;
let sent: Sent[];
let refusal: { code: "invalid" | "not-found"; message: string } | null;
let revision: number;
const initial = canvasStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  refusal = null;
  revision = 1;
  engine.files.clear();
  engine.held = null;
  clearDrafts();
  canvasStore.setState({
    apply: vi.fn(async (command, _session, options) => {
      sent.push({ command, group: options?.group });
      return refusal
        ? ({ ok: false, ...refusal, problems: [], revision } as never)
        : ({ ok: true, revision: ++revision } as never);
    }),
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  await act(async () => vi.runOnlyPendingTimersAsync());
  vi.useRealTimers();
  host.remove();
  canvasStore.setState(initial, true);
  docsStore.setState({ drafts: new Map(), revision: null, result: null });
});

const show = (node: React.ReactNode) => act(async () => root.render(node));
const editor = (text: string, key = "a") => (
  <FieldEditor
    key={key}
    field={field(text)}
    label={NAME}
    placeholder="Describe FASTQC…"
  />
);
/** The field as the page shows it: its text and the view's revision arrive in one store update. */
function Live() {
  const view = useDocs((s) => s.result) as { heading: string } | null;
  return view && editor(view.heading);
}
const pulled = (text: string, at: number) =>
  act(async () =>
    docsStore.setState({ result: { heading: text } as never, revision: at }),
  );
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const texts = () => sent.map((s) => (s.command as { text: string }).text);

describe("F-726 saving", () => {
  it("F-726 UX-83: typing sends one command after 300 ms, and blur sends at once", async () => {
    await show(editor("Reads."));
    const view = focus(NAME);
    type(view, " a");
    type(view, "b");
    await wait(299);
    expect(sent).toHaveLength(0);
    await wait(1);
    expect(texts()).toEqual(["Reads. ab"]);
    expect(sent[0]?.command).toMatchObject({
      kind: "editDocs",
      target: field("").target,
    });
    type(view, "c");
    blur(NAME);
    await wait(0);
    expect(texts()).toEqual(["Reads. ab", "Reads. abc"]);
  });

  it("F-726 UX-83: one burst has one group; a 2 s pause or a new focus starts another", async () => {
    await show(editor("Reads."));
    const view = focus(NAME);
    type(view, "a");
    await wait(500);
    type(view, "b");
    await wait(2100);
    type(view, "c");
    await wait(500);
    blur(NAME);
    focus(NAME);
    type(view, "d");
    await wait(500);
    const groups = sent.map((s) => s.group);
    expect(groups).toHaveLength(4);
    expect(groups[0]).toMatch(/^docs:/);
    expect(groups[1]).toBe(groups[0]);
    expect(new Set(groups).size).toBe(3);
  });

  it("F-726 UX-83: a refused text stays with its reason, also after leaving the page", async () => {
    await show(editor("Reads."));
    refusal = { code: "invalid", message: "A doc comment can't hold */." };
    type(focus(NAME), " */");
    await wait(400);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "can't hold */",
    );
    expect(box(NAME).getAttribute("aria-describedby")).toBe(
      host.querySelector('[role="alert"]')?.id,
    );
    expect(box(NAME).textContent).toBe("Reads. */");
    await show(null);
    await show(editor("Reads.", "b"));
    expect(box(NAME).textContent).toBe("Reads. */");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("*/");
    refusal = { code: "not-found", message: "No such process." };
    type(focus(NAME), "x");
    await wait(400);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "This was removed from the project.",
    );
    refusal = null;
    type(focus(NAME), "y");
    await wait(400);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(docsStore.getState().drafts.size).toBe(0);
  });

  it("F-726 UX-83: a flush sends pending text and doesn't deadlock", async () => {
    await show(editor("Reads."));
    type(focus(NAME), " more");
    await act(async () => canvasStore.getState().flushEdits());
    expect(texts()).toEqual(["Reads. more"]);
  });

  it("F-726 UX-83: an outside change is adopted when clean and not when dirty", async () => {
    await show(<Live />);
    await pulled("Reads.", 1);
    const view = focus(NAME);
    type(view, " mine");
    revision = 5;
    await pulled("Theirs, while dirty.", 5);
    expect(box(NAME).textContent).toBe("Reads. mine");
    await wait(400);
    // the view hasn't caught up with what was just applied
    expect(box(NAME).textContent).toBe("Reads. mine");
    await pulled("Theirs.", 9);
    expect(box(NAME).textContent).toBe("Theirs.");
    expect(document.activeElement).toBe(box(NAME));
    expect(texts()).toEqual(["Reads. mine"]);
  });

  it("F-726 FI-45: the normalised text coming back doesn't reset the editor", async () => {
    await show(<Live />);
    await pulled("Reads.", 1);
    const view = focus(NAME);
    type(view, " more ");
    await wait(400);
    expect(texts()).toEqual(["Reads. more"]);
    const before = view.state;
    await pulled("Reads. more", 2);
    expect(view.state).toBe(before);
  });

  it("F-726 AR-30: the store holds no file text", async () => {
    engine.files.set("README.md", "# Title\n\nSecret body.\n");
    await show(<FileEditor path="README.md" label="README" />);
    await wait(0);
    type(focus("README"), " Edited.");
    await wait(400);
    expect(sent.map((s) => s.command)).toEqual([
      {
        kind: "replaceFileText",
        path: "README.md",
        text: "# Title\n\nSecret body. Edited.\n",
      },
    ]);
    expect(JSON.stringify(docsStore.getState())).not.toContain("Secret");
  });

  it("F-726 UX-83: a file changed elsewhere is read again when nothing is unsent", async () => {
    engine.files.set("README.md", "One.\n");
    await show(<FileEditor path="README.md" label="README" />);
    await wait(0);
    engine.files.set("README.md", "Two.\n");
    await act(async () =>
      canvasStore.setState({
        lastChange: { paths: ["README.md"], revision: 7 } as never,
      }),
    );
    await wait(0);
    expect(box("README").textContent).toBe("Two.");
    expect(sent).toHaveLength(0);
  });
});

describe("F-726 what is unsent", () => {
  const readme = <FileEditor path="README.md" label="README" />;
  const changed = (revision: number) =>
    act(async () =>
      canvasStore.setState({
        lastChange: { paths: ["README.md"], revision } as never,
      }),
    );

  it("F-726 UX-83: leaving before 300 ms sends it", async () => {
    await show(editor("Reads."));
    type(focus(NAME), " more");
    await show(null);
    await wait(0);
    expect(texts()).toEqual(["Reads. more"]);
  });

  it("F-726 UX-83: another project gets none of it", async () => {
    engine.files.set("README.md", "One.\n");
    await show(
      <>
        {editor("Reads.")}
        {readme}
      </>,
    );
    await wait(0);
    type(focus(NAME), " more");
    type(focus("README"), " mine");
    await act(async () =>
      canvasStore.setState({ session: canvasStore.getState().session + 1 }),
    );
    await wait(400);
    await show(null);
    await wait(400);
    expect(sent).toHaveLength(0);
  });

  it("F-726 UX-83: a file read that ends after the project changed is dropped", async () => {
    engine.files.set("README.md", "Old project.\n");
    let release = () => {};
    engine.held = new Promise((resolve) => {
      release = resolve;
    });
    await show(readme);
    await act(async () =>
      canvasStore.setState({ session: canvasStore.getState().session + 1 }),
    );
    await act(async () => release());
    await wait(0);
    expect(host.textContent).not.toContain("Old project.");
  });

  it("F-726 UX-83: a refused text whose declaration is gone leaves nothing marked unsaved", async () => {
    await show(editor("Reads."));
    refusal = { code: "invalid", message: "A doc comment can't hold */." };
    type(focus(NAME), " */");
    await wait(400);
    expect(draftCount()).toBe(1);
    // renamed or removed: its field goes, and what it held can no longer be written
    refusal = { code: "not-found", message: "No such process." };
    await show(null);
    await wait(0);
    expect(draftCount()).toBe(0);
  });

  it.each([
    [
      "a refused text, with why it was refused",
      " */",
      true,
      "A doc comment can't hold */.",
    ],
    [
      "a text not yet sent, as unsaved",
      " more",
      false,
      "This text wasn't saved. Edit it to try again.",
    ],
  ])(
    "F-726 UX-83: a declaration named back has %s",
    async (_, typed, sentFirst, why) => {
      await show(editor("Reads."));
      if (sentFirst)
        refusal = { code: "invalid", message: "A doc comment can't hold */." };
      type(focus(NAME), typed);
      if (sentFirst) await wait(400);
      // renamed within the 300 ms, or after the refusal
      refusal = { code: "not-found", message: "No such process." };
      await show(null);
      await wait(0);
      await show(editor("Reads.", "b"));
      expect(box(NAME).textContent).toBe(`Reads.${typed}`);
      expect(host.querySelector('[role="alert"]')?.textContent).toBe(why);
      expect(draftCount()).toBe(0);
    },
  );

  it("F-726 UX-85: a change to the file beside unsent text is merged into it", async () => {
    engine.files.set("README.md", "One.\n\nTwo.\n");
    await show(readme);
    await wait(0);
    type(focus("README"), " mine");
    engine.files.set("README.md", "Uno.\n\nTwo.\n");
    await changed(7);
    revision = 7;
    await wait(0);
    expect(box("README").textContent).toBe("Uno.Two. mine");
    await wait(400);
    expect(texts()).toEqual(["Uno.\n\nTwo. mine\n"]);
  });
});
