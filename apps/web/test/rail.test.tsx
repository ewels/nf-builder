// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasStore } from "../src/canvas/canvas-store";
import { githubAccount } from "../src/github/account-store";
import {
  type RailGithubView,
  railGithubView,
} from "../src/github/control-view";
import { githubSync } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
import { leftViewStore } from "../src/shell/left-view";
import { pageStore } from "../src/shell/page-store";
import { Rail, RailHost, type RailProps } from "../src/shell/rail";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const originalShowDialog = projectStore().getState().showDialog;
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
  pageStore.getState().reset();
  projectStore().setState({
    status: INITIAL_STATUS,
    showDialog: originalShowDialog,
  });
  githubAccount().setState({ mode: "none", login: null, dialogOpen: false });
});

const SHA = "a".repeat(40);
const source = {
  kind: "github",
  repo: "o/n",
  ref: "main",
  sha: SHA,
} as never;
const ok = (count: number) =>
  ({
    kind: "ok",
    source,
    changes: { added: [], modified: [], deleted: [], managed: [] },
    baselineShas: {},
    count,
  }) as const;
const base = {
  projectId: "p",
  source,
  mode: "token",
  login: "octo",
  changes: ok(0),
  remote: null,
} as const;

const view = (over: Partial<RailGithubView> = {}): RailGithubView => ({
  state: "up-to-date",
  action: "push",
  count: null,
  stateText: "up to date",
  ariaLabel: "GitHub, up to date",
  ...over,
});

const render = (over: Partial<RailProps> = {}) =>
  act(() =>
    root.render(
      <Rail
        page="workflow"
        missing={new Set()}
        github={view()}
        canExport
        onOpen={() => {}}
        onGithub={() => {}}
        onExport={() => {}}
        {...over}
      />,
    ),
  );
const items = () => [...host.querySelectorAll<HTMLButtonElement>(".rail-item")];
const names = () => items().map((b) => b.getAttribute("aria-label"));
const item = (label: string) =>
  items().find(
    (b) => b.querySelector(".rail-label")?.textContent === label,
  ) as HTMLButtonElement;
const LABELS = [
  "Workflow",
  "Params",
  "Samplesheet",
  "Config",
  "Metro map",
  "Docs site",
  "GitHub",
  "Export",
  "Settings",
];

describe("rail", () => {
  it("F-719 step 1 UX-01: nine items in order, only the current page has aria-current", () => {
    const onOpen = vi.fn();
    render({ page: "config", onOpen });
    expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe(
      "Project",
    );
    expect(items().map((b) => b.textContent?.replace(/\d+$/, ""))).toEqual(
      LABELS,
    );
    const current = () =>
      items()
        .filter((b) => b.getAttribute("aria-current") === "page")
        .map((b) => b.getAttribute("aria-label"));
    expect(current()).toEqual(["Config"]);
    render({ page: "github", onOpen });
    expect(current()).toEqual([]);
    for (const label of LABELS)
      if (label !== "GitHub" && label !== "Export")
        act(() => item(label).click());
    expect(onOpen.mock.calls.map((c) => c[0])).toEqual([
      "workflow",
      "params",
      "samplesheets",
      "config",
      "metro",
      "docs",
      "settings",
    ]);
  });

  it("F-719 step 1: Params, Metro map and Docs site carry + only while their file is missing", () => {
    render();
    expect(host.querySelectorAll(".rail-missing")).toHaveLength(0);
    expect(names()).toContain("Params");
    render({ missing: new Set(["params", "metro", "docs"]) });
    const marked = items()
      .filter((b) => b.querySelector(".rail-missing") !== null)
      .map((b) => b.getAttribute("aria-label"));
    expect(marked).toEqual([
      "Params, not created yet",
      "Metro map, not created yet",
      "Docs site, not created yet",
    ]);
    expect(names()).toContain("Samplesheet");
    expect(names()).toContain("Config");
    expect(
      host.querySelector(".rail-missing")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("F-719 step 2 UX-63: the GitHub item names each state and shows a count only for changes", () => {
    const moved = { projectId: "p", sourceSha: SHA, head: "b".repeat(40) };
    const cases = [
      [{ ...base, source: null }, "not linked", "account", null],
      [
        { ...base, source: null, mode: "none", login: null },
        "not linked",
        "account",
        null,
      ],
      [{ ...base, projectId: null }, "not linked", "account", null],
      [{ ...base, mode: "none" }, "signed out", "push", null],
      [
        { ...base, changes: { kind: "no-baseline", source } },
        "changes not checked yet",
        "push",
        null,
      ],
      [base, "up to date", "push", null],
      [{ ...base, changes: ok(1) }, "1 change to push", "push", 1],
      [{ ...base, changes: ok(3) }, "3 changes to push", "push", 3],
      [{ ...base, remote: moved }, "branch moved", "push", null],
      [{ ...base, changes: null }, "checking changes", "push", null],
    ] as const;
    for (const [input, stateText, action, count] of cases) {
      const got = railGithubView(input as never);
      expect(got, stateText).toMatchObject({
        stateText,
        action,
        count,
        ariaLabel: `GitHub, ${stateText}`,
      });
      render({ github: got });
      const github = item("GitHub");
      expect(github.getAttribute("aria-label")).toBe(`GitHub, ${stateText}`);
      expect(github.getAttribute("aria-haspopup")).toBe("dialog");
      expect(github.hasAttribute("aria-current")).toBe(false);
      expect(github.getAttribute("data-state")).toBe(got.state);
      expect(github.getAttribute("data-action")).toBe(action);
      const badge = github.querySelector(".rail-count");
      const moving = stateText === "branch moved";
      expect(badge?.textContent ?? null, stateText).toBe(
        moving ? "!" : count === null ? null : String(count),
      );
      expect(badge?.classList.contains("is-attention") ?? false).toBe(moving);
      if (badge) expect(badge.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("F-719 step 2 F-404: Export is disabled with no stored project", () => {
    const onExport = vi.fn();
    render({ canExport: false, onExport });
    expect(item("Export").disabled).toBe(true);
    render({ canExport: true, onExport });
    act(() => item("Export").click());
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(item("Export").hasAttribute("aria-current")).toBe(false);
  });

  it("F-719 step 2 UX-63: the live rail opens the page, the account dialog, Commit and push and Export", () => {
    const showDialog = vi.fn();
    act(() => {
      projectStore().setState({ showDialog });
      root.render(<RailHost />);
    });
    expect(item("Export").disabled).toBe(true);
    act(() => item("Settings").click());
    expect(pageStore.getState().page).toBe("settings");
    act(() => item("GitHub").click());
    expect(githubAccount().getState().dialogOpen).toBe(true);
    act(() => {
      projectStore().setState({
        status: {
          ...INITIAL_STATUS,
          current: {
            id: "p",
            name: "P",
            source,
          } as unknown as ProjectMeta,
        },
      });
    });
    act(() => item("GitHub").click());
    expect(githubSync().getState().push.open).toBe(true);
    act(() => githubSync().getState().closePush());
    act(() => item("Export").click());
    expect(showDialog).toHaveBeenCalledWith({ kind: "export" });
  });

  it("F-719 ADR-0131: opening or closing a project clears the palette search", async () => {
    leftViewStore.getState().setQuery("fastqc");
    canvasStore.setState({ source: "project" });
    canvasStore.getState().projectGone();
    expect(leftViewStore.getState().query).toBe("");
    leftViewStore.getState().setQuery("star");
    await canvasStore.getState().show({
      name: "p",
      languageVersion: "26.10",
      workflows: [],
      files: [],
      revision: 0,
      layout: { message: null },
    } as never);
    expect(leftViewStore.getState().query).toBe("");
    canvasStore.getState().projectGone();
  });
});
