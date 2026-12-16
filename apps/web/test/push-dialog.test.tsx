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
  preview: "nf-builder/2026-12-16-1",
  message: "Update 4 files",
  ...over,
});
const props = (over: Partial<PushDialogProps> = {}): PushDialogProps => ({
  repo: "o/n",
  phase: { kind: "ready", prep: prep() },
  signedIn: true,
  subject: "Update 4 files",
  description: "Added: docs/usage.md",
  target: "branch",
  branchName: "nf-builder/2026-12-16-1",
  onTarget: vi.fn(),
  onBranchName: vi.fn(),
  onSubject: vi.fn(),
  onDescription: vi.fn(),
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
    expect(host.querySelector("legend")?.textContent).toBe("Push to");
    const radios = [
      ...host.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    ];
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    expect(radios[0]?.closest("label")?.textContent?.trim()).toBe(
      "Commit directly to the main branch",
    );
    expect(
      radios[0]?.closest("label")?.querySelector("code")?.textContent,
    ).toBe("main");
    expect(radios[1]?.closest("label")?.textContent?.trim()).toBe(
      "Create a new branch for this commit and start a pull request",
    );
    // GitHub's order: message, description, then where it goes
    const order = [
      ...host.querySelectorAll("label.dialog-field span, legend"),
    ].map((e) => e.textContent);
    expect(order).toEqual([
      "Commit message",
      "Extended description",
      "Push to",
    ]);
    expect(text()).toContain("Added (1)");
    expect(text()).toContain("Modified (2)");
    expect(text()).toContain("Deleted (1)");
    expect(text()).toContain("docs/usage.md");
    expect(text()).toContain("Layout (canvas positions)");
    const subject = host.querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    expect(subject.required).toBe(true);
    expect(subject.value).toBe("Update 4 files");
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.value).toBe("Added: docs/usage.md");
    expect(button("Commit and push")?.disabled).toBe(false);
  });

  // (see "Push to" below for the moved, tag and deleted-branch cases)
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
    expect(entry.className).toBe("btn btn-secondary btn-sm");
    expect(entry.closest(".push-repo")).not.toBeNull();
  });

  const done = (created: boolean): PushDialogProps["phase"] => ({
    kind: "done",
    unrecorded: created ? "Storage is full." : null,
    result: created
      ? {
          commit: "c".repeat(40),
          branch: "nf-builder/2026-12-16-2",
          created: true,
          commitUrl: "https://github.com/o/n/commit/x",
          compareUrl:
            "https://github.com/o/n/compare/main...nf-builder/2026-12-16-2?expand=1",
        }
      : {
          commit: "c".repeat(40),
          branch: "main",
          created: false,
          commitUrl: `https://github.com/o/n/commit/${"c".repeat(40)}`,
          compareUrl: null,
        },
  });
  const footer = () =>
    [...host.querySelectorAll(".dialog-buttons > *")] as HTMLElement[];

  it("F-409 UX-63: progress is announced in a status region", async () => {
    await show(
      props({
        phase: { kind: "pushing", step: "blobs", done: 2, total: 3 },
      }),
    );
    const status = host.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toContain("Creating 2 of 3 files…");
    expect(status.classList.contains("is-success")).toBe(false);
  });

  it("F-409 UX-63: done shows a success note with a tick in the status region; the footer has Close on the left and View commit and Start a pull request as link buttons opening a new tab", async () => {
    await show(props({ phase: done(true) }));
    const status = host.querySelector('[role="status"]') as HTMLElement;
    expect(status.classList.contains("is-success")).toBe(true);
    expect(status.classList.contains("dialog-note")).toBe(true);
    expect(status.querySelector("svg")).not.toBeNull();
    expect(status.textContent).toContain(
      "Pushed to the new branch nf-builder/2026-12-16-2",
    );
    expect(text()).toContain("couldn't record it: Storage is full.");
    expect(text()).toContain(
      "The next push can't update the imported branch directly, so the dialog will offer a new branch.",
    );
    const [close, view, pr] = footer();
    expect(footer()).toHaveLength(3);
    expect(close?.textContent).toBe("Close");
    expect(close?.classList.contains("dialog-footer-start")).toBe(true);
    expect(close?.classList.contains("btn-secondary")).toBe(true);
    expect(view?.tagName).toBe("A");
    expect(view?.textContent).toBe("View commit");
    expect(view?.className).toBe("btn btn-secondary");
    expect((view as HTMLAnchorElement).target).toBe("_blank");
    expect((view as HTMLAnchorElement).rel).toContain("noopener");
    expect(pr?.tagName).toBe("A");
    expect(pr?.textContent).toBe("Start a pull request");
    expect(pr?.className).toBe("btn btn-primary");
    expect((pr as HTMLAnchorElement).href).toContain("/compare/");
    expect((pr as HTMLAnchorElement).rel).toContain("noopener");

    await show(props({ phase: done(false) }));
    expect(text()).toContain("Pushed to main.");
    const [, direct, ...rest] = footer();
    expect(rest).toHaveLength(0);
    expect(direct?.textContent).toBe("View commit");
    expect(direct?.className).toBe("btn btn-primary");
    expect(host.querySelector('a[href*="/compare/"]')).toBeNull();
  });

  it("F-409 UX-63 WCAG-2.4.3: after a push focus moves to the footer's primary link: Start a pull request for a new branch, View commit for a direct push", async () => {
    await show(props({ phase: done(true) }));
    expect(document.activeElement?.textContent).toBe("Start a pull request");
    await show(props({ phase: { kind: "ready", prep: prep() } }));
    await show(props({ phase: done(false) }));
    expect(document.activeElement?.textContent).toBe("View commit");
  });

  it("F-409 step 3 UX-63: a failure shows the alert with Retry; Commit and push is disabled with a blank commit message (an empty description is fine) or no changes", async () => {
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
    await show(props({ subject: "   " }));
    expect(button("Commit and push")?.disabled).toBe(true);
    await show(props({ description: "" }));
    expect(button("Commit and push")?.disabled).toBe(false);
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

const movedPrep = (): PushPreparation =>
  prep({
    check: {
      target: { kind: "new-branch", reason: "moved", compareBase: "main" },
      head: "b".repeat(40),
      branch: "main",
    },
  });
const radios = () => [
  ...host.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
];
const nameField = () =>
  host.querySelector(".push-target input[type='text']") as HTMLInputElement;
const typeInto = async (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("F-409 push dialog: Push to", () => {
  it("F-409 step 2 UX-63 IO-17: a moved branch disables the branch option with the reason, selects New branch and shows the prefilled name", async () => {
    await show(
      props({
        phase: { kind: "ready", prep: movedPrep() },
        target: "new-branch",
      }),
    );
    const [branch, fresh] = radios();
    expect(branch?.disabled).toBe(true);
    expect(fresh?.checked).toBe(true);
    expect(text()).toContain(
      "main has changed on GitHub since this project was imported or last pushed, so it can't be updated without a merge. Push to a new branch and open a pull request instead.",
    );
    expect(branch?.getAttribute("aria-describedby")).not.toBeNull();
    expect(nameField().value).toBe("nf-builder/2026-12-16-1");
    expect(nameField().disabled).toBe(false);
    expect(button("Commit and push")?.disabled).toBe(false);
  });

  it("F-409 UX-63 IO-17: a tag or commit import and a deleted branch say why the branch can't be updated", async () => {
    const tag = prep({
      check: {
        target: {
          kind: "new-branch",
          reason: "not-a-branch",
          compareBase: "main",
        },
        head: null,
        branch: null,
      },
    });
    await show(
      props({ phase: { kind: "ready", prep: tag }, target: "new-branch" }),
    );
    expect(text()).toContain(
      "This project was imported at a tag or commit, so it has no branch to update.",
    );
    const gone = prep({
      check: {
        target: {
          kind: "new-branch",
          reason: "branch-gone",
          compareBase: "main",
        },
        head: null,
        branch: "dev",
      },
    });
    await show(
      props({ phase: { kind: "ready", prep: gone }, target: "new-branch" }),
    );
    expect(text()).toContain("dev no longer exists on GitHub.");
  });

  it("F-409 UX-63: typing in the commit message and the extended description calls back with each field's text", async () => {
    const p = await show(props());
    const subject = host.querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    await typeInto(subject, "Fix it");
    expect(p.onSubject).toHaveBeenCalledWith("Fix it");
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set?.call(area, "More");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(p.onDescription).toHaveBeenCalledWith("More");
  });

  it("F-409 IO-17: with the fast-forward possible both options are enabled, and picking New branch or editing the name calls back", async () => {
    const p = await show(props());
    const [branch, fresh] = radios();
    expect(branch?.disabled).toBe(false);
    expect(fresh?.disabled).toBe(false);
    expect(host.querySelector(".push-target input[type='text']")).toBeNull();
    await act(async () => fresh?.click());
    expect(p.onTarget).toHaveBeenCalledWith("new-branch");
    await show({ ...p, target: "new-branch" });
    expect(nameField().disabled).toBe(false);
    expect(
      host.querySelector(".push-target label.dialog-field")?.textContent,
    ).toBe("Branch name");
    await typeInto(nameField(), "feature/my-edits");
    expect(p.onBranchName).toHaveBeenCalledWith("feature/my-edits");
  });

  it("F-409 UX-63 IO-17: an invalid name shows the reason under the field with aria-invalid and aria-describedby and disables Commit and push; the imported branch's name points to the other option", async () => {
    await show(props({ target: "new-branch", branchName: "a b" }));
    const field = nameField();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const described = document.getElementById(
      field.getAttribute("aria-describedby") ?? "",
    );
    expect(described?.textContent).toBe(
      "A branch name can't contain spaces or control characters.",
    );
    expect(button("Commit and push")?.disabled).toBe(true);
    await show(props({ target: "new-branch", branchName: "" }));
    expect(text()).toContain("Enter a branch name.");
    expect(button("Commit and push")?.disabled).toBe(true);
    await show(props({ target: "new-branch", branchName: "main" }));
    expect(text()).toContain("That is the imported branch.");
    expect(button("Commit and push")?.disabled).toBe(true);
    await show(props({ target: "new-branch", branchName: "feature/x" }));
    expect(nameField().getAttribute("aria-invalid")).toBe("false");
    expect(button("Commit and push")?.disabled).toBe(false);
  });

  it("F-409 IO-17: after a refused fast-forward the ready phase shows the error with New branch selected; after an existing name the field is invalid and focused", async () => {
    const problem = {
      title: "The branch changed while pushing",
      message:
        "main changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.",
      retry: false,
      signIn: false,
      code: "not-fast-forward" as const,
    };
    await show(
      props({
        phase: { kind: "ready", prep: movedPrep(), problem },
        target: "new-branch",
        branchName: "nf-builder/2026-12-16-2",
      }),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "main changed on GitHub while pushing",
    );
    expect(radios()[1]?.checked).toBe(true);
    expect(nameField().value).toBe("nf-builder/2026-12-16-2");
    // the cursor goes to the name, as after a name that is taken
    expect(document.activeElement).toBe(nameField());
    await show(
      props({
        phase: {
          kind: "ready",
          prep: prep(),
          problem: {
            title: "That branch already exists",
            message:
              "A branch named feature/x already exists on GitHub. Choose another name.",
            retry: false,
            signIn: false,
            code: "ref-exists",
          },
        },
        target: "new-branch",
        branchName: "feature/x",
      }),
    );
    expect(text()).toContain("A branch named feature/x already exists");
    expect(nameField().value).toBe("feature/x");
    expect(nameField().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(nameField());
    // the field is described by the alert that says the name is taken
    const described = (
      nameField().getAttribute("aria-describedby") ?? ""
    ).split(" ");
    expect(
      described.map((id) => document.getElementById(id)?.textContent),
    ).toContainEqual(
      expect.stringContaining(
        "A branch named feature/x already exists on GitHub. Choose another name.",
      ),
    );
  });

  it("F-409 UX-63: the lone button that checks the branch again is named Check the branch again, not Refresh", async () => {
    const p = await show(props());
    expect(button("Refresh")).toBeUndefined();
    await act(async () => button("Check the branch again")?.click());
    expect(p.onRefresh).toHaveBeenCalledTimes(1);
    const again = button("Check the branch again") as HTMLButtonElement;
    expect(again.className).toBe("btn btn-secondary btn-sm");
    expect(again.closest(".push-repo-actions")).not.toBeNull();
  });

  it("F-411 UX-63: each changed path is a button that calls onShowChange with its path, described by the Changes tab hint; the dialog renders no diff", async () => {
    const onShowChange = vi.fn();
    await show(props({ onShowChange }));
    const path = button("main.nf") as HTMLButtonElement;
    expect(path.className).toBe("btn btn-ghost btn-sm push-path");
    const hint = host.querySelector(
      `#${path.getAttribute("aria-describedby")}`,
    );
    expect(hint?.textContent).toBe(
      "Choose a file to see its diff in the Changes tab.",
    );
    // below the scrolling list, so a long list never clips it
    expect(hint?.closest(".push-changes")).toBeNull();
    await act(async () => path.click());
    expect(onShowChange).toHaveBeenCalledWith("main.nf");
    expect(host.querySelector(".push-diff")).toBeNull();
    expect(host.querySelector("[aria-expanded]")).toBeNull();
    // without the callback the paths are plain text
    await show(props());
    expect(button("main.nf")).toBeUndefined();
    expect(host.textContent).toContain("main.nf");
    expect(host.textContent).not.toContain("Choose a file");
  });
});
