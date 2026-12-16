// @vitest-environment jsdom
import type { ChangeList } from "@nf-builder/sources";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PushDialog, type PushDialogProps } from "../src/github/push-dialog";
import type { PushPreparation } from "../src/github/push-flow";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const changes: ChangeList = {
  added: ["docs/usage.md"],
  modified: ["main.nf", "modules/a.nf"],
  deleted: ["old.nf"],
  managed: [{ path: ".nf-builder/layout.json", change: "modified" }],
};
const prep = (over: Partial<PushPreparation> = {}): PushPreparation => ({
  projectId: "p",
  source: { kind: "github", repo: "o/n", ref: "main", sha: "a".repeat(40) },
  changes,
  baselineShas: {},
  count: 4,
  adopted: false,
  check: {
    target: { kind: "branch", branch: "main" },
    head: "a".repeat(40),
    branch: "main",
  },
  checkProblem: null,
  preview: null,
  message: "Update 4 files",
  ...over,
});
const props = (over: Partial<PushDialogProps> = {}): PushDialogProps => ({
  repo: "o/n",
  phase: { kind: "ready", prep: prep() },
  signedIn: true,
  message: "Update 4 files",
  previewDate: new Date(2026, 11, 16),
  onMessage: vi.fn(),
  onPush: vi.fn(),
  onRefresh: vi.fn(),
  onSignIn: vi.fn(),
  onClose: vi.fn(),
  ...over,
});
const show = async (p: PushDialogProps) => {
  await act(async () => root.render(<PushDialog {...p} />));
  return p;
};
const text = () => host.textContent ?? "";
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement | undefined;

describe("F-409 push dialog", () => {
  it("F-409 UX-63: ready lists Added, Modified and Deleted with counts, the repository and branch, a prefilled message, and Commit and push", async () => {
    await show(props());
    expect(host.querySelector("h2")?.textContent).toBe("Commit and push");
    expect(text()).toContain("o/n");
    expect(text()).toContain("Pushes to main.");
    expect(text()).toContain("Added (1)");
    expect(text()).toContain("Modified (2)");
    expect(text()).toContain("Deleted (1)");
    expect(text()).toContain("docs/usage.md");
    expect(text()).toContain("Layout (canvas positions)");
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.value).toBe("Update 4 files");
    expect(button("Commit and push")?.disabled).toBe(false);
  });

  it("F-409 step 2 UX-63 IO-17: a moved branch says a new branch will be created, naming it", async () => {
    await show(
      props({
        phase: {
          kind: "ready",
          prep: prep({
            check: {
              target: {
                kind: "new-branch",
                reason: "moved",
                compareBase: "main",
              },
              head: "b".repeat(40),
              branch: "main",
            },
          }),
        },
      }),
    );
    expect(text()).toContain("main has moved on GitHub");
    expect(text()).toContain("nf-builder/2026-12-16-1");
    const tag = await (async () => {
      await show(
        props({
          phase: {
            kind: "ready",
            prep: prep({
              check: {
                target: {
                  kind: "new-branch",
                  reason: "not-a-branch",
                  compareBase: "main",
                },
                head: null,
                branch: null,
              },
            }),
          },
        }),
      );
      return text();
    })();
    expect(tag).toContain(
      "This project was imported at a tag or commit, so a new branch will be created.",
    );
  });

  it("F-409 UX-63 IO-15: signed out, the push button is Sign in to GitHub…", async () => {
    const p = await show(props({ signedIn: false }));
    expect(button("Commit and push")).toBeUndefined();
    const signIn = button("Sign in to GitHub…") as HTMLButtonElement;
    await act(async () => signIn.click());
    expect(p.onSignIn).toHaveBeenCalledWith(signIn);
  });

  it("F-410 UX-63: a GitHub account entry opens the account dialog, so the header control needn't", async () => {
    const onAccount = vi.fn();
    await show(props({ onAccount }));
    const entry = button("GitHub account…") as HTMLButtonElement;
    await act(async () => entry.click());
    expect(onAccount).toHaveBeenCalledWith(entry);
  });

  it("F-409 UX-63: progress is announced in a status region; done shows View the commit on GitHub, and on a new branch Open a pull request with the compare URL", async () => {
    await show(
      props({
        phase: { kind: "pushing", step: "blobs", done: 2, total: 3 },
      }),
    );
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      "Creating 2 of 3 files…",
    );
    await show(
      props({
        phase: {
          kind: "done",
          unrecorded: null,
          result: {
            commit: "c".repeat(40),
            branch: "main",
            created: false,
            fellBack: false,
            commitUrl: `https://github.com/o/n/commit/${"c".repeat(40)}`,
            compareUrl: null,
          },
        },
      }),
    );
    expect(text()).toContain("Pushed to main.");
    const view = host.querySelector('a[href*="/commit/"]') as HTMLAnchorElement;
    expect(view.textContent).toBe("View the commit on GitHub");
    expect(view.target).toBe("_blank");
    expect(view.rel).toContain("noreferrer");
    await show(
      props({
        phase: {
          kind: "done",
          unrecorded: "Storage is full.",
          result: {
            commit: "c".repeat(40),
            branch: "nf-builder/2026-12-16-2",
            created: true,
            fellBack: false,
            commitUrl: "https://github.com/o/n/commit/x",
            compareUrl:
              "https://github.com/o/n/compare/main...nf-builder/2026-12-16-2?expand=1",
          },
        },
      }),
    );
    expect(text()).toContain(
      "Pushed to the new branch nf-builder/2026-12-16-2",
    );
    expect(text()).toContain("couldn't record it: Storage is full.");
    expect(
      (host.querySelector('a[href*="/compare/"]') as HTMLAnchorElement)
        .textContent,
    ).toBe("Open a pull request on GitHub");
  });

  it("F-409 step 3 UX-63: a failure shows the alert with Retry; Commit and push is disabled with an empty message or no changes", async () => {
    const p = await show(
      props({
        phase: {
          kind: "failed",
          prep: prep(),
          problem: {
            title: "Couldn't reach GitHub",
            message: "Check your connection and try again. Nothing was pushed.",
            retry: true,
            signIn: false,
          },
        },
      }),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Couldn't reach GitHub",
    );
    await act(async () => button("Retry")?.click());
    expect(p.onPush).toHaveBeenCalled();
    await show(props({ message: "   " }));
    expect(button("Commit and push")?.disabled).toBe(true);
    await show(
      props({
        phase: {
          kind: "ready",
          prep: prep({
            count: 0,
            changes: { added: [], modified: [], deleted: [], managed: [] },
          }),
        },
      }),
    );
    expect(button("Commit and push")?.disabled).toBe(true);
  });
});
