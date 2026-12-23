// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { githubBadge, railGithubView } from "../src/github/control-view";
import { pushStore } from "../src/github/push-store";
import { githubSync } from "../src/github/sync-store";
import { projectStore } from "../src/project/project-store";
import { GithubPage } from "../src/shell/github-page";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ changes: async () => new Promise(() => {}) }),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SHA = "a".repeat(40);
const source = { kind: "github", repo: "o/n", ref: "main", sha: SHA } as const;
const linked = { id: "p", name: "P", source } as unknown as ProjectMeta;
const unlinked = { id: "p", name: "P" } as unknown as ProjectMeta;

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
  githubSync().setState({ current: null, currentId: null, remote: null });
  pushStore().setState({ sessions: {} });
});

const show = async (current: ProjectMeta, mode: "token" | "none" = "token") => {
  await act(async () => {
    projectStore().setState({ status: { ...INITIAL_STATUS, current } });
    githubAccount().setState({ mode, login: mode === "token" ? "octo" : null });
    root.render(<GithubPage />);
  });
};
const changed = (count: number) =>
  act(() => {
    githubSync().setState({
      currentId: "p",
      current: {
        kind: "ok",
        source,
        changes: {
          added: [],
          modified: Array.from({ length: count }, (_, i) => `f${i}`),
          deleted: [],
          managed: [],
        },
        baselineShas: {},
        count,
      },
    });
  });
const badge = () => host.querySelector(".page-bar .badge");
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement | undefined;

describe("F-722 GitHub page", () => {
  it("F-722 step 1 UX-63 ADR-0131: a linked project has its repository, the change count and the two actions", async () => {
    await show(linked);
    changed(3);
    expect(host.querySelector("h2#page-title")?.textContent).toBe("GitHub");
    expect(host.querySelector(".page-path")?.textContent).toBe("o/n");
    expect(badge()?.textContent).toBe("3 changes to push");
    expect(badge()?.className).toBe("badge badge-neutral");
    expect(host.querySelector(".page-body")?.getAttribute("data-layout")).toBe(
      "fill",
    );
    const view = host.querySelector(".page-actions a") as HTMLAnchorElement;
    expect(view.textContent).toBe("View on GitHub (opens in a new tab)");
    expect(view.href).toBe("https://github.com/o/n/tree/main");
    expect(view.target).toBe("_blank");
    expect(view.rel).toContain("noopener");
    expect(view.className).toBe("btn btn-secondary");
    const check = button("Check the branch again") as HTMLButtonElement;
    expect(check.className).toBe("btn btn-secondary");
    const prepare = vi.fn(async () => {});
    pushStore().setState({ prepare });
    await act(async () => check.click());
    expect(prepare).toHaveBeenCalledWith("p");
  });

  it("F-722 UX-63: the badge says up to date, branch moved or signed out", async () => {
    await show(linked);
    changed(0);
    expect(badge()?.textContent).toBe("Up to date");
    expect(badge()?.className).toBe("badge badge-success");
    act(() => githubSync().getState().noteRemote("p", SHA, "b".repeat(40)));
    expect(badge()?.textContent).toBe("Branch moved");
    expect(badge()?.className).toBe("badge badge-warning");
    await show(linked, "none");
    expect(badge()?.textContent).toBe("Signed out");
  });

  it("F-722 UX-63: githubBadge capitalises every state of the rail's item", () => {
    const base = {
      projectId: "p",
      source,
      mode: "token" as const,
      login: "octo",
      changes: null,
      remote: null,
    };
    expect(githubBadge(railGithubView(base))).toEqual({
      tone: "neutral",
      text: "Checking changes",
    });
    expect(
      githubBadge(
        railGithubView({
          ...base,
          changes: { kind: "no-baseline", source },
        }),
      ),
    ).toEqual({ tone: "neutral", text: "Changes not checked yet" });
    expect(githubBadge(railGithubView({ ...base, source: null }))).toEqual({
      tone: "neutral",
      text: "Not linked",
    });
  });

  it("F-722 UX-63: a project that isn't linked says so and offers Export project… and GitHub account…", async () => {
    await show(unlinked);
    expect(badge()?.textContent).toBe("Not linked");
    expect(host.querySelector(".page-path")).toBeNull();
    expect(host.querySelector(".page-actions")).toBeNull();
    await vi.waitFor(() =>
      expect(host.querySelector("h3")?.textContent).toBe(
        "This project isn't on GitHub yet",
      ),
    );
    expect(host.textContent).toContain(
      "This project isn't linked to a GitHub repository. Export it and commit the files with Git, or tick Create a GitHub repository when you start a new project.",
    );
    const showDialog = vi.spyOn(projectStore().getState(), "showDialog");
    const exporting = button("Export project…") as HTMLButtonElement;
    expect(exporting.className).toBe("btn btn-primary btn-lg");
    await act(async () => exporting.click());
    expect(projectStore().getState().dialog).toEqual({ kind: "export" });
    showDialog.mockRestore();
    const account = button("GitHub account…") as HTMLButtonElement;
    expect(account.className).toBe("btn btn-secondary btn-lg");
    await act(async () => account.click());
    expect(githubAccount().getState().dialogOpen).toBe(true);
    expect(githubAccount().getState().opener).toBe(account);
  });
});
