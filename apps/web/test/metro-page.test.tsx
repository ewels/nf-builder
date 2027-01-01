// @vitest-environment jsdom
// The Metro map page (F-720, ADR 0132): its badge, the bar's actions and view modes, and where the map comes from.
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
    stations: 1,
    status: "idle",
    message: null,
    settingsOpen: true,
    setSettingsOpen: () => {},
    maps: ["assets/metro_map.mmd"] as readonly string[] | null,
    drawing: null as {
      path: string;
      text: string;
      svg: string | null;
      status: string;
      message: string | null;
      logoLeftOut: boolean;
    } | null,
    show: () => () => {},
  },
}));
vi.mock("../src/metro/metro-store", () => ({
  useMetro: <T,>(selector: (s: typeof metro.state) => T): T =>
    selector(metro.state),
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
  metro.state = {
    ...metro.state,
    files: null,
    status: "idle",
    maps: [PATH],
    drawing: null,
  };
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
const pane = () =>
  vi.waitFor(() => {
    const found = host.querySelector(".metro-pane");
    if (found === null) throw new Error("no pane yet");
    return found;
  });

describe("metro map page", () => {
  it("F-720 step 3 UX-20: the title, the path, and Not created yet with no view modes", async () => {
    await show(null, []);
    expect(host.querySelector("h2")?.textContent).toBe("Metro map");
    expect(host.querySelector(".page-path")?.textContent).toBe(PATH);
    expect(badge()?.textContent).toBe("Not created yet");
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(button("Regenerate…")).toBeUndefined();
  });

  it("F-720 step 3 FI-52 FI-55 F-727: only a map nf-builder didn't make has a badge", async () => {
    await show({ mmd: marked("graph LR\n"), svg: "<svg/>" });
    expect(badge()).toBeNull();
    await show({ mmd: "graph LR\n", svg: null });
    expect(badge()?.textContent).toBe("Imported");
    expect(badge()?.className).toContain("badge-neutral");
  });

  it("F-720 step 5 FI-55: Regenerate…, Download SVG (disabled with no drawing) and Map, Split, Code are in the page bar", async () => {
    const show_ = vi.fn();
    projectStore().setState({ showDialog: show_ });
    await show({ mmd: marked("graph LR\n"), svg: null });
    const bar = host.querySelector(".page-bar") as HTMLElement;
    expect(
      [...bar.querySelectorAll('[role="radio"]')].map((r) => r.textContent),
    ).toEqual(["Map", "Split", "Code"]);
    expect((button("Download SVG") as HTMLButtonElement).disabled).toBe(true);
    act(() => button("Regenerate…")?.click());
    expect(show_).toHaveBeenCalledWith({ kind: "regenerate-metro" });
    await show({ mmd: marked("graph LR\n"), svg: "<svg/>" });
    act(() => button("Download SVG")?.click());
    expect(downloads.mock.calls[0]?.[1]).toBe("metro_map.svg");
    expect(new TextDecoder().decode(downloads.mock.calls[0]?.[0])).toBe(
      "<svg/>",
    );
  });

  it("F-720 step 5 UX-27: Map shows the pane alone with no details column, Split the pane then the code, Code the code alone", async () => {
    await show({ mmd: marked("graph LR\n"), svg: "<svg/>" });
    await pane();
    expect(host.querySelector(".code-pane")).toBeNull();
    expect(host.querySelector('[aria-label="Details"]')).toBeNull();
    act(() => button("Split")?.click());
    const panes = [...host.querySelectorAll(".metro-pane, .code-pane")];
    expect(panes.map((p) => p.className)).toEqual(["metro-pane", "code-pane"]);
    expect(host.querySelector<HTMLElement>(".code-pane")?.dataset.path).toBe(
      PATH,
    );
    act(() => button("Code")?.click());
    expect(host.querySelector(".metro-pane")).toBeNull();
  });

  it("F-716 step 4 FI-55: the map says where it comes from, and links to nf-metro", async () => {
    await show({ mmd: marked("graph LR\n"), svg: "<svg/>" });
    const found = await pane();
    expect(found.querySelector(".metro-note p")?.textContent).toBe(
      "Drawn from the entry workflow by nf-metro. Each line runs to a final step.",
    );
    const about = found.querySelector(".metro-note a") as HTMLAnchorElement;
    expect(about.textContent).toBe("About nf-metro");
    expect(about.getAttribute("href")).toBe(
      "https://github.com/seqeralabs/nf-metro",
    );
    expect(about.getAttribute("target")).toBe("_blank");
  });
});

describe("F-724 imported metro map page", () => {
  const NOTE = "nf-builder draws this map but doesn't change it.";
  const note = () => host.querySelector('[role="note"]')?.textContent;
  const drawing = (path: string, logoLeftOut = false) => ({
    path,
    text: "%%metro title: x\ngraph LR\n",
    svg: "<svg>drawn</svg>",
    status: "idle",
    message: null,
    logoLeftOut,
  });

  it("F-724 FI-55: the note says it isn't changed, with Replace, and Download saves the drawing", async () => {
    const dialog = vi.fn();
    projectStore().setState({ showDialog: dialog });
    metro.state = { ...metro.state, drawing: drawing(PATH, true) };
    await show({ mmd: "graph LR\n", svg: "<svg>theirs</svg>" });
    expect(note()).toBe(
      `${NOTE} Edit it in Code, or replace it with one that follows the workflow. Its logo isn't drawn here.`,
    );
    act(() => button("Replace with a generated map…")?.click());
    expect(dialog).toHaveBeenCalledWith({ kind: "regenerate-metro" });
    expect(button("Regenerate…")).toBeUndefined();
    act(() => button("Download SVG")?.click());
    expect(downloads.mock.calls[0]?.[1]).toBe("metro_map.svg");
    expect(new TextDecoder().decode(downloads.mock.calls[0]?.[0])).toBe(
      "<svg>drawn</svg>",
    );
    act(() => button("Code")?.click());
    expect(note()).toBeUndefined();
  });

  it("F-724 UX-16: another map has no Replace, its own file name, and a picker that lists the main map as not created", async () => {
    const other = "docs/flow.mmd";
    metro.state = {
      ...metro.state,
      maps: [other],
      drawing: drawing(other),
    };
    await show({ mmd: null, svg: null }, [other]);
    expect(badge()?.textContent).toBe("Imported");
    expect(note()).toBe(`${NOTE} Edit it in Code.`);
    expect(button("Replace with a generated map…")).toBeUndefined();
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
