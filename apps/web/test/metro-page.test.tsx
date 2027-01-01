// @vitest-environment jsdom
// The Metro map page (F-720, ADR 0132): its badge, the bar's actions and view modes, and where the map comes from.
import { metroHash } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { projectStore } from "../src/project/project-store";
import { pageStore } from "../src/shell/page-store";
import { ProjectPage } from "../src/shell/project-page";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const metro = vi.hoisted(() => ({
  state: {
    files: null as { mmd: string | null; svg: string | null } | null,
    foreignSvg: false,
    maps: ["assets/metro_map.mmd"] as readonly string[] | null,
    drawing: null as { path: string; svg: string | null } | null,
  },
}));
vi.mock("../src/metro/metro-store", () => ({
  useMetro: <T,>(selector: (s: typeof metro.state) => T): T =>
    selector(metro.state),
}));
// the editor itself is tested in metro-editor.test.tsx
vi.mock("../src/metro/metro-editor", () => ({
  default: (p: { path: string; imported: boolean; foreign: boolean }) => (
    <section
      className="metro-editor"
      data-path={p.path}
      data-imported={p.imported}
      data-foreign={p.foreign}
    />
  ),
}));
vi.mock("../src/code/code-pane", () => ({
  CodePane: ({ path }: { path: string }) => (
    <section className="code-pane" data-path={path} />
  ),
}));
const downloads = vi.hoisted(() => vi.fn());
vi.mock("../src/project/download", () => ({ downloadBytes: downloads }));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ metroPreview: () => new Promise(() => {}) }),
}));

const PATH = "assets/metro_map.mmd";
const marked = (body: string): string =>
  `%% Built by nf-builder from the entry workflow.\n${body}`;

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
const showDialog = projectStore().getState().showDialog;
beforeEach(() => {
  downloads.mockClear();
  URL.createObjectURL = () => "blob:test/map";
  URL.revokeObjectURL = () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  projectStore().setState({ showDialog });
  pageStore.getState().reset();
  metro.state = { files: null, foreignSvg: false, maps: [PATH], drawing: null };
});

async function show(
  files: { mmd: string | null; svg: string | null } | null,
  paths: string[] = [PATH],
): Promise<void> {
  metro.state = { ...metro.state, files };
  act(() =>
    canvasStore.setState({
      summary: { files: paths.map((path) => ({ path })) } as never,
    }),
  );
  act(() => root.render(null));
  await act(async () => root.render(<ProjectPage page="metro" />));
}
const badge = () => host.querySelector(".page-bar .badge");
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const editor = () =>
  vi.waitFor(() => {
    const found = host.querySelector<HTMLElement>(".metro-editor");
    if (found === null) throw new Error("no editor yet");
    return found;
  });
const built = { mmd: marked("graph LR\n"), svg: "<svg/>" };
const drawing = (path: string) => ({ path, svg: "<svg>drawn</svg>" });
const text = () =>
  new TextDecoder().decode(downloads.mock.calls.at(-1)?.[0] as Uint8Array);

describe("metro map page", () => {
  it("F-720 step 3 UX-20: the title, the path, and Not created yet with no view modes", async () => {
    await show(null, []);
    expect(host.querySelector("h2")?.textContent).toBe("Metro map");
    expect(host.querySelector(".page-path")?.textContent).toBe(PATH);
    expect(badge()?.textContent).toBe("Not created yet");
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(button("Build from workflow…")).toBeUndefined();
  });

  it("F-720 step 3 FI-52 FI-55 F-727: only a map nf-builder didn't make has a badge", async () => {
    await show(built);
    expect(badge()).toBeNull();
    await show({ mmd: "graph LR\n", svg: null });
    expect(badge()?.textContent).toBe("Imported");
    expect(badge()?.className).toContain("badge-neutral");
  });

  it("F-727 FI-55: Build from workflow…, Download SVG (disabled with no drawing) and Map, Split, Code are in the page bar", async () => {
    const show_ = vi.fn();
    projectStore().setState({ showDialog: show_ });
    await show({ mmd: marked("graph LR\n"), svg: null });
    const bar = host.querySelector(".page-bar") as HTMLElement;
    expect(
      [...bar.querySelectorAll('[role="radio"]')].map((r) => r.textContent),
    ).toEqual(["Map", "Split", "Code"]);
    expect((button("Download SVG") as HTMLButtonElement).disabled).toBe(true);
    act(() => button("Build from workflow…")?.click());
    expect(show_).toHaveBeenCalledWith({ kind: "regenerate-metro" });
    metro.state = { ...metro.state, drawing: drawing(PATH) };
    await show({ mmd: marked("graph LR\n"), svg: null });
    act(() => button("Download SVG")?.click());
    expect(downloads.mock.calls[0]?.[1]).toBe("metro_map.svg");
    expect(text()).toBe("<svg>drawn</svg>");
  });

  it("F-727 FI-55: with no drawing from the editor, Download SVG saves the project's SVG only while it is the map's", async () => {
    const mmd = marked("graph LR\n");
    await show({
      mmd,
      svg: `<!-- nf-builder: rendered from ${PATH} sha256:${metroHash(mmd)} -->\n<svg/>`,
    });
    expect((button("Download SVG") as HTMLButtonElement).disabled).toBe(false);
    await show({ mmd: `${mmd}%% more\n`, svg: "<svg>old</svg>" });
    expect((button("Download SVG") as HTMLButtonElement).disabled).toBe(true);
  });

  it("F-727 UX-27: Map shows the editor alone, Split the editor then the code, Code the code alone", async () => {
    await show(built);
    const found = await editor();
    expect(found.dataset).toMatchObject({
      path: PATH,
      imported: "false",
      foreign: "false",
    });
    expect(host.querySelector(".code-pane")).toBeNull();
    act(() => button("Split")?.click());
    const panes = [...host.querySelectorAll(".metro-editor, .code-pane")];
    expect(panes.map((p) => p.className)).toEqual([
      "metro-editor",
      "code-pane",
    ]);
    // the editor stays as it was, so its frame isn't loaded again
    expect(panes[0]).toBe(found);
    act(() => button("Code")?.click());
    expect(host.querySelector(".metro-editor")).toBeNull();
  });
});

describe("F-724 imported metro map page", () => {
  it("F-724 FI-55: an imported main map is editable, can be built over, and downloads the editor's drawing", async () => {
    const dialog = vi.fn();
    projectStore().setState({ showDialog: dialog });
    metro.state = { ...metro.state, foreignSvg: true, drawing: drawing(PATH) };
    await show({ mmd: "graph LR\n", svg: "<svg>theirs</svg>" });
    const found = await editor();
    expect(found.dataset).toMatchObject({
      imported: "true",
      foreign: "false",
    });
    act(() => button("Build from workflow…")?.click());
    expect(dialog).toHaveBeenCalledWith({ kind: "regenerate-metro" });
    act(() => button("Download SVG")?.click());
    expect(text()).toBe("<svg>drawn</svg>");
  });

  it("F-724 UX-16: another map has no Build from workflow, its own file name, and a picker that lists the main map as not created", async () => {
    const other = "docs/flow.mmd";
    metro.state = { ...metro.state, maps: [other], drawing: drawing(other) };
    await show({ mmd: null, svg: null }, [other]);
    expect(badge()?.textContent).toBe("Imported");
    expect(button("Build from workflow…")).toBeUndefined();
    act(() => button("Download SVG")?.click());
    expect(downloads.mock.calls[0]?.[1]).toBe("flow.svg");
    const found = () =>
      host.querySelector<HTMLButtonElement>(
        '[role="combobox"][aria-label="Metro map file"]',
      );
    await vi.waitFor(() => expect(found()).not.toBeNull());
    const picker = found() as HTMLButtonElement;
    expect(picker.textContent).toContain(other);
    act(() => picker.click());
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options.map((o) => o.textContent)).toEqual([
      "assets/metro_map.mmdNot created yet",
      other,
    ]);
    act(() => (options[0] as HTMLElement).click());
    expect(badge()?.textContent).toBe("Not created yet");
    expect(found()).not.toBeNull();
  });
});
