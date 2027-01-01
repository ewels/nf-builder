// @vitest-environment jsdom
// F-727 (FI-52): the differences beside the metro map, and the edits their actions send.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Differences,
  MetroDifferencesPanel,
  MetroDifferencesView,
} from "../src/metro/metro-differences";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({
  result: null as unknown,
  changed: [] as (() => void)[],
}));
vi.mock("../src/engine/engine-client", () => ({
  getEngine: () => ({ metroDifferences: async () => engine.result }),
  onEngineChange: (listener: () => void) => {
    engine.changed.push(listener);
    return () => {};
  },
}));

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
  engine.changed.length = 0;
});

const NONE: Differences = {
  revision: 1,
  added: [],
  removed: [],
  byName: [],
  processes: ["W:A", "W:B"],
  stations: [{ id: "a", label: "A" }],
  scope: null,
  ignored: 0,
};
const added = {
  process: "W:B",
  name: "B",
  pattern: "^W:B$",
  link: "^W:B$",
  processes: 1,
  from: ["a"],
  to: [],
  section: "s",
};
const dead = {
  station: "a",
  label: "Aligner",
  pattern: "^W:GONE$",
  only: true,
  written: true,
};

const onEdit = vi.fn();
const onSelect = vi.fn();
async function show(over: Partial<Differences>, readOnly = false) {
  onEdit.mockClear();
  await act(async () =>
    root.render(
      <MetroDifferencesView
        differences={{ ...NONE, ...over }}
        readOnly={readOnly}
        busy={false}
        onEdit={onEdit}
        onSelect={onSelect}
      />,
    ),
  );
}
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const click = (name: string) => act(async () => button(name)?.click());
async function pick(label: string, option: string) {
  await act(async () =>
    host.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click(),
  );
  await act(async () =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((o) => o.textContent === option)
      ?.click(),
  );
}

describe("F-727 metro differences panel", () => {
  it("F-727: with none it says the map shows every process, and collapses", async () => {
    await show({});
    expect(host.querySelector("h3")?.textContent).toBe(
      "Differences from the workflow",
    );
    expect(host.textContent).toContain("The map shows every process.");
    const toggle = host.querySelector("h3 button") as HTMLButtonElement;
    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(
      host.querySelector<HTMLElement>(".metro-differences-body")?.hidden,
    ).toBe(true);
  });

  it("F-727: ignored processes are said beside the map showing every other", async () => {
    await show({ ignored: 1 });
    expect(host.textContent).toContain(
      "The map shows every process, apart from 1 ignored.",
    );
    await show({ ignored: 3 });
    expect(host.textContent).toContain(
      "The map shows every process, apart from 3 ignored.",
    );
  });

  it("F-727: a refused change leaves the actions usable", async () => {
    engine.result = { ...NONE, added: [added] };
    const panel = (refusals: number) =>
      act(async () =>
        root.render(
          <MetroDifferencesPanel
            path="assets/metro_map.mmd"
            readOnly={false}
            ready={true}
            refusals={refusals}
            onEdit={() => {}}
            onSelect={() => {}}
          />,
        ),
      );
    await panel(0);
    await click("Ignore");
    expect((button("Ignore") as HTMLButtonElement).disabled).toBe(true);
    await panel(1);
    expect((button("Ignore") as HTMLButtonElement).disabled).toBe(false);
  });

  it("F-727: a new process is added between its neighbours, linked to a station or ignored", async () => {
    await show({ added: [added] });
    expect(host.querySelector("h3 .badge")?.textContent).toBe("1");
    expect(host.textContent).toContain("W:B");
    await click("Add station");
    expect(onEdit).toHaveBeenLastCalledWith([
      {
        op: "add-station",
        label: "B",
        section: "s",
        pattern: "^W:B$",
        from: ["a"],
        to: [],
      },
    ]);
    await pick("Link B to a station", "A");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "link", station: "a", pattern: "^W:B$" },
    ]);
    await click("Ignore");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "ignore", pattern: "^W:B$" },
    ]);
  });

  it("F-727: a workflow says how many processes it stands for; with no link only Ignore is offered", async () => {
    await show({
      added: [{ ...added, pattern: "^W:SUB:", link: null, processes: 3 }],
    });
    expect(host.textContent).toContain("3 processes");
    expect(button("Add station")).toBeUndefined();
    expect(host.querySelector('[role="combobox"]')).toBeNull();
    expect(button("Ignore")).toBeDefined();
  });

  it("F-727: a dead link's station is deleted, relinked or kept without a link", async () => {
    await show({ removed: [dead] });
    expect(host.textContent).toContain("No process matches ^W:GONE$");
    const unlink = { op: "unlink", station: "a", pattern: "^W:GONE$" };
    await click("Delete station");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "delete-station", station: "a" },
    ]);
    await pick("Link Aligner to a process", "W:B");
    expect(onEdit).toHaveBeenLastCalledWith([
      unlink,
      { op: "link", station: "a", pattern: "^W:B$" },
    ]);
    await click("Keep without a link");
    expect(onEdit).toHaveBeenLastCalledWith([unlink]);
    await click("Aligner");
    expect(onSelect).toHaveBeenCalledWith("a");
  });

  it("F-727: a link among others is removed; one auto_process implies has no line to remove", async () => {
    await show({ removed: [{ ...dead, only: false }] });
    expect(button("Delete station")).toBeUndefined();
    await click("Remove link");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "unlink", station: "a", pattern: "^W:GONE$" },
    ]);
    await show({ removed: [{ ...dead, written: false }], scope: "W" });
    expect(button("Keep without a link")).toBeUndefined();
    await pick("Link Aligner to a process", "W:B");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "link", station: "a", pattern: "B" },
    ]);
  });

  it("F-727: stations are linked by name in one change; a read-only project has no actions", async () => {
    const byName = [
      { station: "a", pattern: "^W:A$" },
      { station: "b", pattern: "^W:B$" },
    ];
    await show({ byName });
    await click("Link 2 stations by name");
    expect(onEdit).toHaveBeenLastCalledWith([
      { op: "link", ...byName[0] },
      { op: "link", ...byName[1] },
    ]);
    await show({ byName, added: [added], removed: [dead] }, true);
    expect(
      [...host.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["Differences from the workflow2", "Aligner"]);
    expect(host.querySelector('[role="combobox"]')).toBeNull();
  });

  it("F-727: the panel reads again after a change, and takes no second action before it", async () => {
    engine.result = { ...NONE, added: [added] };
    const edits = vi.fn();
    await act(async () =>
      root.render(
        <MetroDifferencesPanel
          path="assets/metro_map.mmd"
          readOnly={false}
          ready={true}
          refusals={0}
          onEdit={edits}
          onSelect={() => {}}
        />,
      ),
    );
    await click("Add station");
    expect((button("Add station") as HTMLButtonElement).disabled).toBe(true);
    await click("Add station");
    expect(edits).toHaveBeenCalledOnce();
    engine.result = { ...NONE, revision: 2 };
    await act(async () => {
      for (const listener of engine.changed) listener();
    });
    expect(host.textContent).toContain("The map shows every process.");
    expect(document.activeElement).toBe(host.querySelector("h3 button"));
    engine.result = null;
    await act(async () => {
      for (const listener of engine.changed) listener();
    });
    expect(host.textContent).toBe("");
  });

  it("F-727: a row's buttons share one line, and its select follows them", async () => {
    await show({ added: [added], removed: [dead] });
    const rows = [...host.querySelectorAll(".metro-difference-actions")].map(
      (actions) =>
        // the select's own list, closed, follows it
        [...actions.querySelectorAll(":scope > :not([popover])")].map(
          (child) =>
            child.matches(".metro-difference-buttons")
              ? [...child.children].map((b) => b.textContent)
              : child.matches('[role="combobox"]')
                ? child.getAttribute("aria-label")
                : child.outerHTML,
        ),
    );
    expect(rows).toEqual([
      [["Add station", "Ignore"], "Link B to a station"],
      [["Delete station", "Keep without a link"], "Link Aligner to a process"],
    ]);
  });
});
