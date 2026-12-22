// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { projectStore } from "../src/project/project-store";
import SettingsPage from "../src/shell/settings-page";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const original = projectStore().getState();
let root: Root;
let host: HTMLElement;
const rename = vi.fn(async () => {});
const showDialog = vi.fn();

beforeEach(() => {
  rename.mockClear();
  showDialog.mockClear();
  projectStore().setState({ rename, showDialog });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  projectStore().setState({
    status: INITIAL_STATUS,
    rename: original.rename,
    showDialog: original.showDialog,
  });
  githubAccount().setState({ mode: "none", login: null, dialogOpen: false });
});

const meta = (ref?: string | null): ProjectMeta =>
  ({
    id: "p",
    name: "rnaseq",
    source:
      ref === undefined
        ? undefined
        : { kind: "github", repo: "o/n", ref, sha: "a".repeat(40) },
  }) as unknown as ProjectMeta;

function show(
  current: ProjectMeta | null,
  versions: readonly string[] = ["26.10"],
): void {
  act(() => {
    projectStore().setState({ status: { ...INITIAL_STATUS, current } });
    root.render(<SettingsPage languageVersions={versions} />);
  });
}

const input = () => host.querySelector("input") as HTMLInputElement;
const type = (value: string) =>
  act(() => {
    input().focus();
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    set?.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (name: string) =>
  act(() => {
    input().dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  });
const button = (text: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);

describe("project settings", () => {
  it("F-719 step 3 IO-01: Name commits on Enter and blur, reverts on Escape, refuses an empty name", () => {
    show(meta());
    expect(input().value).toBe("rnaseq");
    expect(host.textContent).toContain(
      "Used for the folder and the exported zip.",
    );
    type("  sarek ");
    key("Enter");
    expect(rename).toHaveBeenLastCalledWith("p", "sarek");
    type("chipseq");
    act(() => input().blur());
    expect(rename).toHaveBeenLastCalledWith("p", "chipseq");
    rename.mockClear();
    type("other");
    key("Escape");
    expect(input().value).toBe("rnaseq");
    type("   ");
    key("Enter");
    expect(host.textContent).toContain("Enter a name of 1 to 100 characters.");
    expect(rename).not.toHaveBeenCalled();
    key("Escape");
    // a change in surrounding space only resets the field
    type(" rnaseq ");
    key("Enter");
    expect(input().value).toBe("rnaseq");
    expect(rename).not.toHaveBeenCalled();
  });

  it("F-719 step 3 UX-01 LA-02: the version select lists the installed packs", () => {
    show(meta(), ["26.10", "27.04"]);
    expect(host.textContent).toContain("Nextflow version");
    expect(host.textContent).toContain(
      "Sets the syntax, components and checks for this project.",
    );
    const options = [...host.querySelectorAll('[role="option"]')].map((o) =>
      o.getAttribute("data-value"),
    );
    expect(options).toEqual(["26.10", "27.04"]);
  });

  it("F-719 step 3 UX-63 ADR-0123: a linked project shows repository, branch and View on GitHub", () => {
    githubAccount().setState({ mode: "token", login: "octo" });
    show(meta("main"));
    const link = host.querySelector("a") as HTMLAnchorElement;
    expect(link.textContent).toBe("View on GitHub (opens in a new tab)");
    expect(link.getAttribute("href")).toBe("https://github.com/o/n/tree/main");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.querySelector("svg")).not.toBeNull();
    expect(host.textContent).toContain("o/n");
    expect(host.textContent).toContain("main");
    expect(host.textContent).toContain("Signed in as octo");
    expect(host.textContent).toContain("The GitHub repository stays as it is.");
    act(() => button("GitHub account…")?.click());
    expect(githubAccount().getState().dialogOpen).toBe(true);
    show(meta(null));
    expect(host.textContent).toContain("Default branch");
    act(() => githubAccount().setState({ mode: "studio", login: null }));
    expect(host.textContent).toContain("Connected via Studio");
    act(() => githubAccount().setState({ mode: "none", login: null }));
    show(meta());
    expect(host.textContent).toContain(
      "This project isn't linked to a GitHub repository.",
    );
    expect(host.textContent).toContain("Not signed in");
    expect(host.textContent).not.toContain("repository stays");
    expect(host.querySelector("a")).toBeNull();
  });

  it("F-719 step 3: Delete project… opens the confirmation", () => {
    show(meta());
    const remove = button("Delete project…");
    expect(remove?.className).toBe("btn btn-danger-outline");
    act(() => remove?.click());
    expect(showDialog).toHaveBeenCalledWith({ kind: "delete" });
    show(null);
    expect(host.textContent).toContain(
      "This project isn't stored in this browser, so it can't be renamed or deleted.",
    );
    expect(host.querySelector("input")).toBeNull();
    expect(button("Delete project…")).toBeUndefined();
    expect(host.textContent).toContain("Nextflow version");
  });

  it("F-719 UX-63 QA-10: each value row is a term with its description", () => {
    githubAccount().setState({ mode: "token", login: "octo" });
    show(meta("main"));
    const rows = [...host.querySelectorAll("dl")].map((list) => [
      list.querySelector("dt")?.textContent,
      list.querySelector("dd")?.textContent,
    ]);
    expect(rows).toEqual([
      ["Repository", "o/n"],
      ["Branch", "main"],
      ["Account", "Signed in as octo"],
    ]);
  });
});
