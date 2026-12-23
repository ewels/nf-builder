// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangesList } from "../src/github/changes-list";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const changes = {
  added: ["docs/usage.md"],
  modified: ["main.nf", "modules/a.nf"],
  deleted: ["old.nf"],
  managed: [{ path: ".nf-builder/layout.json", change: "modified" as const }],
};
const rows = () => [...host.querySelectorAll("button")];

describe("F-722 changes list", () => {
  it("F-722 step 1 UX-63: files are grouped under Added, Modified and Deleted headings with counts, the chosen one marked, then the layout note", () => {
    act(() =>
      root.render(
        <ChangesList
          changes={changes}
          selected={{ path: "main.nf", change: "modified" }}
          onSelect={() => {}}
        />,
      ),
    );
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Added (1)",
      "Modified (2)",
      "Deleted (1)",
    ]);
    expect(rows().map((r) => r.textContent)).toEqual([
      "docs/usage.md",
      "main.nf",
      "modules/a.nf",
      "old.nf",
    ]);
    expect(rows().map((r) => r.getAttribute("aria-current"))).toEqual([
      null,
      "true",
      null,
      null,
    ]);
    expect(host.textContent).toContain("Layout (canvas positions)");
  });

  it("F-722 step 2 UX-63: choosing a file reports its path and keeps focus on its row", () => {
    const onSelect = vi.fn();
    act(() =>
      root.render(
        <ChangesList changes={changes} selected={null} onSelect={onSelect} />,
      ),
    );
    const row = rows()[2] as HTMLButtonElement;
    row.focus();
    act(() => row.click());
    expect(onSelect).toHaveBeenCalledWith("modules/a.nf");
    expect(document.activeElement).toBe(row);
  });

  it("F-722 UX-63: an empty group has no heading", () => {
    act(() =>
      root.render(
        <ChangesList
          changes={{ ...changes, added: [], deleted: [], managed: [] }}
          selected={null}
          onSelect={() => {}}
        />,
      ),
    );
    expect(host.querySelectorAll("h3")).toHaveLength(1);
    expect(host.textContent).not.toContain("Layout");
  });
});
