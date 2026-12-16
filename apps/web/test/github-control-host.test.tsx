// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { GithubControlHost } from "../src/github/github-control";
import { githubSync } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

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
  projectStore().setState({ status: INITIAL_STATUS });
  githubAccount().setState({ mode: "none", login: null, dialogOpen: false });
  githubSync().setState({
    current: null,
    currentId: null,
    remote: null,
    push: { open: false, opener: null, returnFocus: true, handOff: false },
  });
});

const meta = (linked: boolean): ProjectMeta =>
  ({
    id: "p",
    name: "P",
    source: linked
      ? { kind: "github", repo: "o/n", ref: "main", sha: "a".repeat(40) }
      : undefined,
  }) as unknown as ProjectMeta;

const show = (linked: boolean) => {
  act(() => {
    projectStore().setState({
      status: { ...INITIAL_STATUS, current: meta(linked) },
    });
    githubAccount().setState({ mode: "token", login: "octo" });
    githubSync().setState({
      currentId: "p",
      current: {
        kind: "ok",
        source: meta(true).source as never,
        changes: { added: [], modified: ["a"], deleted: [], managed: [] },
        baselineShas: {},
        count: 2,
      },
    });
    root.render(<GithubControlHost />);
  });
  return host.querySelector("button") as HTMLButtonElement;
};

describe("F-410 step 1 UX-63: the header control", () => {
  it("F-410 UX-63: a linked project gets one status button that opens Commit and push", () => {
    const button = show(true);
    expect(host.querySelectorAll("button")).toHaveLength(1);
    expect(button.textContent).toBe("Sync · 2 changes");
    expect(button.querySelector("svg.action-icon")).not.toBeNull();
    // with changes to push it is the header's primary button (ADR 0117 point 13)
    expect(button.classList.contains("btn-primary")).toBe(true);
    act(() => button.click());
    expect(githubSync().getState().push.open).toBe(true);
    expect(githubAccount().getState().dialogOpen).toBe(false);
  });

  it("F-410 UX-63: a project that isn't linked keeps the account button, which opens the account dialog and says so", () => {
    const button = show(false);
    expect(button.textContent).toBe("Not synced");
    expect(button.classList.contains("btn-ghost")).toBe(true);
    expect(button.querySelector("svg.action-icon")).not.toBeNull();
    expect(button.getAttribute("aria-label")).toContain("Not synced");
    expect(button.getAttribute("aria-label")).toContain("isn't linked");
    act(() => button.click());
    expect(githubSync().getState().push.open).toBe(false);
    expect(githubAccount().getState().dialogOpen).toBe(true);
  });
});
