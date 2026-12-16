// @vitest-environment jsdom
import type { ChangeList } from "@nf-builder/sources";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeEntry } from "../src/github/changes-tab";
import { ChangesView, type ChangesViewProps } from "../src/github/changes-view";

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

const list: ChangeList = {
  added: ["added.md"],
  modified: ["main.nf", "b.nf"],
  deleted: ["old.txt"],
  managed: [{ path: ".nf-builder/layout.json", change: "modified" }],
};
const none: ChangeList = { added: [], modified: [], deleted: [], managed: [] };
const selected: ChangeEntry = { path: "main.nf", change: "modified" };

const props = (over: Partial<ChangesViewProps> = {}): ChangesViewProps => ({
  repo: "o/n",
  state: { kind: "ok", changes: list, count: 4 },
  selected,
  focus: 0,
  onSelect: vi.fn(),
  onCommit: vi.fn(),
  renderDiff: (e) => <div data-testid="diff">{`${e.change}:${e.path}`}</div>,
  ...over,
});
const show = async (p: ChangesViewProps) => {
  await act(async () => root.render(<ChangesView {...p} />));
  return p;
};
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement | undefined;

describe("F-411 Changes view", () => {
  it("F-411 UX-63: the Changes view groups Added, Modified and Deleted with counts, marks the selected path aria-current and renders its diff", async () => {
    await show(props());
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Added (1)",
      "Modified (2)",
      "Deleted (1)",
    ]);
    expect(host.textContent).toContain("4 changes to push to o/n");
    expect(host.textContent).toContain("Layout (canvas positions)");
    const current = host.querySelectorAll('[aria-current="true"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("main.nf");
    expect(host.querySelector('[data-testid="diff"]')?.textContent).toBe(
      "modified:main.nf",
    );
    expect(host.textContent).toContain("main.nf");
    expect(host.querySelector(".changes-path")).not.toBeNull();
  });

  it("F-411 UX-63: choosing a path calls onSelect; Commit and push… calls onCommit with the button", async () => {
    const p = await show(props());
    await act(async () => button("added.md")?.click());
    expect(p.onSelect).toHaveBeenCalledWith("added.md");
    const commit = button("Commit and push…") as HTMLButtonElement;
    expect(commit.className).toContain("btn-primary");
    await act(async () => commit.click());
    expect(p.onCommit).toHaveBeenCalledWith(commit);
  });

  it("F-411 UX-63: with no changes it says No changes to push and Commit and push… stays enabled; while loading it says Checking the changes…; without a baseline it points to Commit and push…", async () => {
    const empty = await show(
      props({
        state: { kind: "ok", changes: none, count: 0 },
        selected: null,
      }),
    );
    expect(host.textContent).toContain("No changes to push");
    expect(host.textContent).not.toContain("0 changes");
    expect(button("Commit and push…")?.disabled).toBe(false);
    await act(async () => button("Commit and push…")?.click());
    expect(empty.onCommit).toHaveBeenCalledTimes(1);
    await show(props({ state: { kind: "loading" }, selected: null }));
    expect(host.textContent).toContain("Checking the changes…");
    await show(props({ state: { kind: "no-baseline" }, selected: null }));
    expect(host.textContent).toContain(
      "nf-builder hasn't compared this project with GitHub yet. Commit and push… checks it.",
    );
    expect(button("Commit and push…")?.disabled).toBe(false);
  });

  it("F-411 UX-63 WCAG-2.4.3: a rise in focus moves focus to the selected path", async () => {
    await show(props({ focus: 0 }));
    expect(document.activeElement).toBe(document.body);
    await show(props({ focus: 1 }));
    expect(document.activeElement?.textContent).toBe("main.nf");
    expect(document.activeElement?.getAttribute("aria-current")).toBe("true");
    (document.activeElement as HTMLElement).blur();
    await show(props({ focus: 1 }));
    expect(document.activeElement).toBe(document.body);
    await show(props({ focus: 2 }));
    expect(document.activeElement?.textContent).toBe("main.nf");
  });
});
