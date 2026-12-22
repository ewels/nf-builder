// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { problemsStore } from "../src/problems/problems-store";
import { readOnlyStore } from "../src/read-only/read-only-store";
import { pageStore } from "../src/shell/page-store";
import { PageFrame } from "../src/shell/project-page";
import { PagePanel } from "../src/views/page-panel";
import { CONFIG_MODES } from "../src/views/view-mode";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// the editor itself is Monaco's; the pane around it is what matters here
vi.mock("../src/code/code-pane", () => ({
  CodePane: ({
    path,
    readOnly,
    onLocalCopy,
  }: {
    path: string;
    readOnly: string | null;
    onLocalCopy?: () => void;
  }) => (
    <section
      className="code-pane"
      data-path={path}
      data-reason={readOnly ?? ""}
      data-copy={onLocalCopy === undefined ? "no" : "yes"}
    />
  ),
}));

const PATH = "nextflow.config";
let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
const initial = canvasStore.getState();
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  problemsStore.setState({ registry: [] });
  pageStore.getState().reset();
  readOnlyStore.setState({ readOnly: false });
});

const show = (path = PATH) =>
  act(() =>
    root.render(
      <PagePanel
        path={path}
        modes={CONFIG_MODES}
        visual={<div className="visual">form</div>}
      />,
    ),
  );
const panel = () => host.querySelector("#page-panel") as HTMLElement;
const press = (key: string, target: Element = document.body) =>
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

describe("page panel", () => {
  it("F-720 step 1 UX-27: a page file starts in its first mode, which is pinned", () => {
    show();
    expect(panel().dataset.viewMode).toBe("graph");
    expect(panel().querySelector(".visual")).not.toBeNull();
    expect(panel().querySelector(".code-pane")).toBeNull();
    expect(pageStore.getState().modes[PATH]).toBe("graph");
    // a mode chosen elsewhere afterwards doesn't move it
    act(() => canvasStore.getState().rememberMode("code"));
    expect(panel().dataset.viewMode).toBe("graph");
  });

  it("F-720 UX-27 ADR-0127: a new page file opens in the last chosen mode, and G, S and C are remembered", () => {
    show();
    press("s");
    expect(panel().dataset.viewMode).toBe("split");
    expect(panel().querySelector(".view-divider")).not.toBeNull();
    expect(panel().querySelector(".code-pane")).not.toBeNull();
    expect(canvasStore.getState().preferredMode).toBe("split");
    show("conf/base.config");
    expect(panel().dataset.viewMode).toBe("split");
    expect(panel().querySelector<HTMLElement>(".code-pane")?.dataset.path).toBe(
      "conf/base.config",
    );
    press("c");
    expect(panel().querySelector(".visual")).toBeNull();
    press("g");
    expect(canvasStore.getState().preferredMode).toBeNull();
    show();
    expect(panel().dataset.viewMode).toBe("split");
  });

  it("F-720 UX-70: typing in a field or a read-only window switches nothing", () => {
    show();
    const input = document.createElement("input");
    host.append(input);
    press("c", input);
    readOnlyStore.setState({ readOnly: true });
    press("c");
    expect(pageStore.getState().modes[PATH]).toBe("graph");
  });

  it("F-720 FI-22: a registry module's file is read-only, with Make local copy", () => {
    problemsStore.setState({
      registry: [{ path: "modules/nf-core/fastqc", module: "nf-core/fastqc" }],
    });
    show("modules/nf-core/fastqc/nextflow.config");
    press("c");
    const code = panel().querySelector<HTMLElement>(".code-pane");
    expect(code?.dataset.reason).toBe("registry");
    expect(code?.dataset.copy).toBe("yes");
  });
});

describe("page frame", () => {
  it("F-720 UX-20: the page bar shows the path, the badge and the actions, and fill marks the body", () => {
    const html = renderToStaticMarkup(
      <PageFrame
        title="Metro map"
        path="assets/metro_map.mmd"
        badge={{ tone: "warning", text: "Out of date" }}
        actions={<button type="button">Regenerate…</button>}
        layout="fill"
      >
        <div />
      </PageFrame>,
    );
    expect(html).toContain('class="badge badge-warning"');
    expect(html).toContain("Out of date");
    expect(html).toContain("Regenerate…");
    expect(html).toContain('data-layout="fill"');
  });

  it("F-720: without them the bar has no badge and the body keeps the column layout", () => {
    const html = renderToStaticMarkup(
      <PageFrame title="GitHub">
        <div />
      </PageFrame>,
    );
    expect(html).not.toContain("badge");
    expect(html).not.toContain("page-actions");
    expect(html).toContain('data-layout="column"');
  });
});
