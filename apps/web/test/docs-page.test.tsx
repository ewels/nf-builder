// @vitest-environment jsdom
// The Docs site page (F-720, ADR 0132, FI-42, FI-43): what publishing adds, or the files once they are all there.
import type { DocsPublishingPreview } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { projectStore } from "../src/project/project-store";
import { ProjectPage } from "../src/shell/project-page";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({ preview: {} as unknown }));
vi.mock("../src/engine/engine-client", async (original) => ({
  ...(await original<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ docsPublishingPreview: async () => engine.preview }),
}));

const WORKFLOW = ".github/workflows/docs.yml";

let root: Root;
let host: HTMLElement;
const initial = canvasStore.getState();
const addDocsPublishing = projectStore().getState().addDocsPublishing;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  canvasStore.setState(initial, true);
  projectStore().setState({ addDocsPublishing });
});

async function show(
  preview: Partial<DocsPublishingPreview>,
  paths: string[] = [],
) {
  engine.preview = {
    revision: 1,
    creates: [],
    readme: false,
    kept: [],
    ...preview,
  };
  const add = vi.fn(async () => undefined);
  const openPath = vi.fn(async () => "file" as const);
  projectStore().setState({ addDocsPublishing: add });
  act(() =>
    canvasStore.setState({
      openPath,
      summary: { files: paths.map((path) => ({ path })) } as never,
    }),
  );
  act(() => root.render(null));
  await act(async () => root.render(<ProjectPage page="docs" />));
  // with the workflow there, the files and the Pages step are under Publishing (F-726)
  if (paths.includes(WORKFLOW))
    await vi.waitFor(async () => {
      await act(async () => undefined);
      const publishing = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.startsWith("Publishing"),
      );
      if (!publishing) throw new Error("no list yet");
      await act(async () => publishing.click());
    });
  await vi.waitFor(async () => {
    await act(async () => undefined);
    if (host.querySelector(".page-missing h3") === null)
      throw new Error("no body yet");
  });
  return { add, openPath };
}
const badge = () => host.querySelector(".page-bar .badge");
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const statuses = () =>
  [...host.querySelectorAll(".docs-files li .status")].map(
    (e) => e.textContent,
  );

const SOME = {
  creates: [WORKFLOW, "docs/output.md"],
  readme: true,
  kept: ["docs/usage.md"],
};

describe("docs site page", () => {
  it("F-720 step 4 F-606 FI-43: files New or Kept as it is, the README row, the Pages note and Add 2 files, which adds", async () => {
    const { add } = await show(SOME, ["docs/usage.md"]);
    expect(host.querySelector("h2")?.textContent).toBe("Docs site");
    expect(host.querySelector(".page-path")?.textContent).toBe(WORKFLOW);
    expect(badge()?.textContent).toBe("Not created yet");
    expect(host.querySelector("h3")?.textContent).toBe(
      "Publish a documentation site",
    );
    expect(host.textContent).toContain(
      "Adds a GitHub Actions workflow that builds a documentation site from the pipeline with nf-docs and publishes it to GitHub Pages. Existing files are never overwritten.",
    );
    expect(
      host.querySelector('a[href="https://github.com/ewels/nf-docs"]'),
    ).not.toBeNull();
    expect(host.textContent).toContain("docs/output.md");
    expect(host.textContent).toContain("docs/usage.md");
    expect(statuses()).toEqual([
      "New",
      "New",
      "Section added",
      "Kept as it is",
    ]);
    expect(host.textContent).toContain(
      "After pushing, turn on GitHub Pages with the source set to GitHub Actions.",
    );
    await act(async () => button("Add 2 files")?.click());
    expect(add).toHaveBeenCalledTimes(1);
  });

  it("F-720 step 4 FI-43: with the workflow there and files gone, the badge is Files missing; a README section alone reads Add docs publishing", async () => {
    await show({ creates: ["docs/usage.md"] }, [WORKFLOW]);
    expect(badge()?.textContent).toBe("Files missing");
    expect(badge()?.className).toContain("badge-warning");
    expect(button("Add 1 file")).toBeDefined();
    await show({ readme: true }, [WORKFLOW]);
    expect(button("Add docs publishing")).toBeDefined();
  });

  it("F-720 step 4 FI-43: a refused add shows the message and can be tried again", async () => {
    await show(SOME);
    act(() =>
      projectStore().setState({
        addDocsPublishing: vi.fn(async () => {
          throw new Error("Docs publishing is already set up.");
        }),
      }),
    );
    await act(async () => button("Add 2 files")?.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "already set up",
    );
    expect(button("Add 2 files")?.disabled).toBe(false);
  });

  it("F-720 step 4 FI-42: with nothing to add it is Set up: the four files as links and the one-time Pages step, and no Add button", async () => {
    const { openPath } = await show({}, [WORKFLOW]);
    expect(badge()?.textContent).toBe("Set up");
    expect(badge()?.className).toContain("badge-success");
    const links = [...host.querySelectorAll(".docs-files li button")];
    expect(links.map((l) => l.textContent)).toEqual([
      "docs/usage.md",
      "docs/output.md",
      WORKFLOW,
      "README.md",
    ]);
    expect(host.textContent).toContain("Turn on GitHub Pages once");
    expect(host.textContent).toContain(
      "In the repository's Settings → Pages, set Source to GitHub Actions.",
    );
    expect(host.querySelector(".btn-primary")).toBeNull();
    act(() => (links[1] as HTMLButtonElement).click());
    expect(openPath).toHaveBeenCalledWith("docs/output.md");
  });
});
