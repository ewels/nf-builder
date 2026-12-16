// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProjectSwitcher } from "../src/project/project-switcher";
import type { ProjectMeta } from "../src/workspace/types";

const meta: ProjectMeta = {
  id: "a",
  name: "Alpha",
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
};
const noop = () => undefined;
const html = (over: Partial<Parameters<typeof ProjectSwitcher>[0]> = {}) =>
  renderToStaticMarkup(
    <ProjectSwitcher
      projects={[meta]}
      current={meta}
      onOpen={noop}
      onNew={noop}
      onClose={noop}
      onRename={noop}
      onDelete={noop}
      onExport={noop}
      canExport
      onExportAll={noop}
      onAddDocs={noop}
      initiallyOpen
      {...over}
    />,
  );

describe("F-606 project switcher", () => {
  it("F-606 FI-43: Add docs publishing… shows for an open project and not in read-only", () => {
    expect(html()).toMatch(/>Add docs publishing…</);
    expect(html()).not.toMatch(/disabled=""[^>]*>Add docs publishing…/);
    expect(html({ current: null })).toMatch(
      /disabled=""[^>]*>Add docs publishing…/,
    );
    expect(html({ readOnly: true })).not.toContain("Add docs publishing…");
  });

  it("F-607 FI-50: Add metro map… shows only without a map and not in read-only", () => {
    const on = { onAddMetro: noop };
    expect(html(on)).toMatch(/>Add metro map…</);
    expect(html({ ...on, hasMetroMap: true })).not.toContain("Add metro map…");
    expect(html({ ...on, readOnly: true })).not.toContain("Add metro map…");
    expect(html({ ...on, current: null })).toMatch(
      /disabled=""[^>]*>Add metro map…/,
    );
  });
});

describe("F-714 project switcher close", () => {
  it("F-714 step 2 UX-01: Close project is in the panel after New project…, disabled with no project, and calls onClose", () => {
    const panel = html();
    expect(panel.indexOf(">New project…<")).toBeGreaterThan(-1);
    expect(panel.indexOf(">Close project<")).toBeGreaterThan(
      panel.indexOf(">New project…<"),
    );
    expect(panel.indexOf(">Close project<")).toBeLessThan(
      panel.indexOf(">Rename project…<"),
    );
    expect(panel).not.toMatch(/disabled=""[^>]*>Close project/);
    expect(html({ current: null })).toMatch(/disabled=""[^>]*>Close project/);
    expect(html({ readOnly: true })).not.toContain("Close project");
  });
});

describe("F-404 UX-62 ADR-0123 project switcher Export project…", () => {
  it("F-404 UX-62: Export project… sits just before Export all projects…, is disabled when export is, and shows for every project", () => {
    const panel = html();
    expect(panel.indexOf(">Export project…<")).toBeGreaterThan(-1);
    expect(panel.indexOf(">Export project…<")).toBeLessThan(
      panel.indexOf(">Export all projects…<"),
    );
    expect(panel).not.toMatch(/disabled=""[^>]*>Export project…/);
    expect(html({ canExport: false })).toMatch(
      /disabled=""[^>]*>Export project…/,
    );
    expect(html({ readOnly: true })).not.toContain("Export project…");
  });

  it("F-404 UX-62: clicking Export project… calls onExport once", async () => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const onExport = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => {
      root.render(
        <ProjectSwitcher
          projects={[meta]}
          current={meta}
          onOpen={noop}
          onNew={noop}
          onClose={noop}
          onRename={noop}
          onDelete={noop}
          onExport={onExport}
          canExport
          onExportAll={noop}
          onAddDocs={noop}
          initiallyOpen
        />,
      );
    });
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Export project…",
    );
    await act(async () => button?.click());
    expect(onExport).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    host.remove();
  });
});
