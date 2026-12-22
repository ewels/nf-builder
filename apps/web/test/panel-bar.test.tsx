// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import {
  fileTabFor,
  moduleSpecTabFor,
  type WorkflowTab,
} from "../src/canvas/canvas-store";
import { readOnlyStore } from "../src/read-only/read-only-store";
import { schemaStore } from "../src/schema/schema-store";
import { PanelBar } from "../src/views/panel-bar";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function mount(tab: Parameters<typeof PanelBar>[0]["tab"], mode: string) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <PanelBar tab={tab} mode={mode as "graph" | "preview"} />,
    ),
  );
  return host;
}
const modes = (host: HTMLElement) =>
  [...host.querySelectorAll('[role="radio"]')].map((b) => b.textContent);

const meta = moduleSpecTabFor(
  "modules/local/a/meta.yml",
) as unknown as WorkflowTab;

afterEach(() => readOnlyStore.setState({ readOnly: false }));

describe("F-713 UX-20 UX-27 panel bar", () => {
  it("F-713 UX-27: a meta.yml tab's toggle reads Form, Split, Code", () => {
    expect(modes(mount(meta, "graph"))).toEqual(["Form", "Split", "Code"]);
  });

  it("F-713 UX-27 FI-30: a Markdown tab's toggle reads Preview, Split, Code, with no Graph", () => {
    const host = mount(
      fileTabFor("README.md") as unknown as WorkflowTab,
      "preview",
    );
    expect(modes(host)).toEqual(["Preview", "Split", "Code"]);
    expect(modes(host)).not.toContain("Graph");
  });

  it("F-713 UX-04 UX-20: read-only, the bar has no toggle", () => {
    readOnlyStore.setState({ readOnly: true });
    expect(mount(meta, "graph").querySelector(".panel-bar")).toBeNull();
    expect(
      mount(
        fileTabFor("README.md") as unknown as WorkflowTab,
        "preview",
      ).querySelector(".view-mode-toggle"),
    ).toBeNull();
  });
});
