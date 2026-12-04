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
});
