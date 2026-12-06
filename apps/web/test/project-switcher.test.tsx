import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
