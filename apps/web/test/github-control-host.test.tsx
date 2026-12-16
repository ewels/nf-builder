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
    expect(button.classList.contains("btn-primary")).toBe(true);
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe("sync");
    act(() => button.click());
    expect(githubSync().getState().push.open).toBe(true);
    expect(githubAccount().getState().dialogOpen).toBe(false);
  });

  it("F-410 UX-63: a project that isn't linked keeps the account button, which opens the account dialog and says so", () => {
    const button = show(false);
    expect(button.textContent).toBe("Not linked");
    expect(button.classList.contains("btn-ghost")).toBe(true);
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe(
      "github",
    );
    expect(button.getAttribute("aria-label")).toContain("isn't linked");
    act(() => button.click());
    expect(githubSync().getState().push.open).toBe(false);
    expect(githubAccount().getState().dialogOpen).toBe(true);
  });

  it("F-410 UX-63: the account button shows the GitHub mark for Connect GitHub, the login and Connected via Studio, and Not linked for a project that isn't linked", () => {
    const icon = () =>
      host.querySelector("button svg")?.getAttribute("data-icon");
    const render = (
      mode: "none" | "token" | "studio",
      login: string | null,
    ) => {
      act(() => {
        githubAccount().setState({ mode, login });
        root.render(<GithubControlHost />);
      });
      return host.querySelector("button") as HTMLButtonElement;
    };
    expect(render("none", null).textContent).toBe("Connect GitHub");
    expect(icon()).toBe("github");
    expect(render("token", "octo").textContent).toBe("octo");
    expect(icon()).toBe("github");
    expect(render("studio", null).textContent).toBe("Connected via Studio");
    expect(icon()).toBe("github");
    expect(host.querySelector("button path")?.getAttribute("fill")).toBe(
      "currentColor",
    );
    show(false);
    expect(host.querySelector("button")?.textContent).toBe("Not linked");
    expect(icon()).toBe("github");
  });

  it("F-410 UX-63 ADR 0124: the status button is btn-primary only for changes and btn-secondary in signed out, check changes, branch moved and up to date", () => {
    const states: [string, () => void][] = [
      [
        "Sync · signed out",
        () => githubAccount().setState({ mode: "none", login: null }),
      ],
      [
        "Sync · check changes",
        () =>
          githubSync().setState({
            current: {
              kind: "no-baseline",
              source: meta(true).source as never,
            },
          }),
      ],
      [
        "Sync · branch moved",
        () =>
          githubSync().setState({
            remote: {
              projectId: "p",
              sourceSha: "a".repeat(40),
              head: "b".repeat(40),
            },
          } as never),
      ],
      ["Sync · 2 changes", () => githubSync().setState({ remote: null })],
      [
        "Sync · up to date",
        () =>
          githubSync().setState({
            remote: null,
            current: {
              kind: "ok",
              source: meta(true).source as never,
              changes: { added: [], modified: [], deleted: [], managed: [] },
              baselineShas: {},
              count: 0,
            },
          }),
      ],
    ];
    for (const [label, arrange] of states) {
      const button = show(true);
      act(() => {
        arrange();
        root.render(<GithubControlHost />);
      });
      const now = host.querySelector("button") as HTMLButtonElement;
      expect(now.textContent, label).toBe(label);
      const primary = label === "Sync · 2 changes";
      expect(now.classList.contains("btn-primary"), label).toBe(primary);
      expect(now.classList.contains("btn-secondary"), label).toBe(!primary);
      expect(now.disabled, label).toBe(false);
      expect(now.classList.contains("btn-ghost"), label).toBe(false);
      expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe(
        "sync",
      );
      act(() => githubAccount().setState({ mode: "token", login: "octo" }));
    }
  });
});
