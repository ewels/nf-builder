// @vitest-environment jsdom
import type { ChangeList } from "@nf-builder/sources";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommitForm, type CommitFormProps } from "../src/github/commit-form";
import type { PushPreparation } from "../src/github/push-flow";
import type { PushDone, PushForm } from "../src/github/push-session";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let title: HTMLElement;
beforeEach(() => {
  title = document.createElement("h2");
  title.id = "page-title";
  title.tabIndex = -1;
  host = document.createElement("div");
  host.className = "github-side";
  document.body.append(title, host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  title.remove();
});

const changes: ChangeList = {
  added: ["docs/usage.md"],
  modified: ["main.nf", "modules/a.nf"],
  deleted: ["old.nf"],
  managed: [],
};
const prep = (over: Partial<PushPreparation> = {}): PushPreparation => ({
  projectId: "p",
  source: { kind: "github", repo: "o/n", ref: "main", sha: "a".repeat(40) },
  changes,
  count: 4,
  adopted: false,
  check: {
    target: { kind: "branch", branch: "main" },
    head: "a".repeat(40),
    branch: "main",
  },
  checkProblem: null,
  preview: "nf-builder/2026-12-16-1",
  ...over,
});
const form = (over: Partial<PushForm> = {}): PushForm => ({
  subject: "Update 4 files",
  description: "Added: docs/usage.md",
  target: "branch",
  branchName: "nf-builder/2026-12-16-1",
  ...over,
});
const list = (count = 4): CommitFormProps["list"] => ({
  kind: "ok",
  count,
});
const props = (over: Partial<CommitFormProps> = {}): CommitFormProps => ({
  list: list(),
  phase: { kind: "ready", prep: prep() },
  last: null,
  form: form(),
  signedIn: true,
  account: "Signed in as octo",
  onEdit: vi.fn(),
  onPush: vi.fn(),
  onCheck: vi.fn(),
  onRetryChanges: vi.fn(),
  onSignIn: vi.fn(),
  onAccount: vi.fn(),
  onCloseResult: vi.fn(),
  ...over,
});
const show = async (over: Partial<CommitFormProps> = {}) => {
  const p = props(over);
  await act(async () => root.render(<CommitForm {...p} />));
  return p;
};
const text = () => host.textContent ?? "";
const button = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement | undefined;
const pushButton = () => button("Commit and push 4 files");
const radios = () => [
  ...host.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
];
const nameField = () =>
  host.querySelector(".push-target input[type='text']") as HTMLInputElement;
const statuses = () => [...host.querySelectorAll('[role="status"]')];
const alert = () => host.querySelector('[role="alert"]');
const movedPrep = () =>
  prep({
    check: {
      target: { kind: "new-branch", reason: "moved", compareBase: "main" },
      head: "b".repeat(40),
      branch: "main",
    },
  });
const type = async (
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const done = (
  created: boolean,
  unrecorded: string | null = null,
): PushDone => ({
  unrecorded,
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
        commitUrl: "https://github.com/o/n/commit/x",
        compareUrl: null,
      },
});
const problem = (over: object = {}) => ({
  title: "Couldn't reach GitHub",
  message: "Check your connection and try again. Nothing was pushed.",
  retry: true,
  signIn: false,
  ...over,
});

describe("F-722 commit form", () => {
  it("F-722 step 1 UX-63: ready shows the message, the description, where it goes and Commit and push N files", async () => {
    await show();
    expect(host.querySelector("form")?.getAttribute("aria-label")).toBe(
      "Commit and push",
    );
    expect(host.querySelector("legend")?.textContent).toBe("Push to");
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    expect(radios()[0]?.closest("label")?.textContent?.trim()).toBe(
      "Commit directly to main",
    );
    expect(
      radios()[0]?.closest("label")?.querySelector("code")?.textContent,
    ).toBe("main");
    expect(radios()[1]?.closest("label")?.textContent?.trim()).toBe(
      "Create a new branch",
    );
    expect(
      [...host.querySelectorAll("label > span, legend")]
        .map((e) => e.textContent?.trim())
        .slice(0, 3),
    ).toEqual(["Commit message", "Extended description", "Push to"]);
    const subject = host.querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    expect(subject.required).toBe(true);
    expect(subject.value).toBe("Update 4 files");
    const area = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.rows).toBe(3);
    expect(area.value).toBe("Added: docs/usage.md");
    expect(pushButton()?.disabled).toBe(false);
    expect(text()).toContain("Signed in as octo");
    // with nothing happening the count is read out, not shown
    expect(statuses()).toHaveLength(2);
    expect(statuses()[1]?.textContent).toBe("4 changes");
    expect(statuses()[1]?.className).toBe("visually-hidden");
  });

  it("F-722 UX-63: one change reads as 1 file, and every button has type button so Enter never pushes", async () => {
    const p = await show({ list: list(1) });
    expect(button("Commit and push 1 file")).toBeDefined();
    for (const b of host.querySelectorAll("button"))
      expect(b.type).toBe("button");
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    host.querySelector("form")?.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(p.onPush).not.toHaveBeenCalled();
  });

  it("F-722 step 5 UX-63 IO-15: signed out, the push button is Sign in to GitHub…, also with nothing to push", async () => {
    const p = await show({ signedIn: false });
    expect(pushButton()).toBeUndefined();
    const signIn = button("Sign in to GitHub…") as HTMLButtonElement;
    await act(async () => signIn.click());
    expect(p.onSignIn).toHaveBeenCalledWith(signIn);
    await show({ signedIn: false, list: list(0) });
    expect(button("Sign in to GitHub…")).toBeDefined();
  });

  it("F-722 UX-63: the account row opens the account dialog", async () => {
    const p = await show();
    const entry = button("GitHub account…") as HTMLButtonElement;
    expect(entry.className).toBe("btn btn-ghost btn-sm");
    await act(async () => entry.click());
    expect(p.onAccount).toHaveBeenCalledWith(entry);
  });

  it("F-722 step 3 UX-63: progress is announced, fields are disabled and the push button keeps its place but ignores clicks", async () => {
    const p = await show({
      phase: {
        kind: "pushing",
        prep: prep(),
        step: "blobs",
        done: 2,
        total: 3,
      },
    });
    expect(statuses()[1]?.textContent).toBe("Creating 2 of 3 files…");
    expect(host.querySelector("input")?.disabled).toBe(true);
    expect(host.querySelector("textarea")?.disabled).toBe(true);
    const push = pushButton() as HTMLButtonElement;
    expect(push.disabled).toBe(false);
    expect(push.getAttribute("aria-disabled")).toBe("true");
    await act(async () => push.click());
    expect(p.onPush).not.toHaveBeenCalled();
    for (const [step, words] of [
      ["tree", "Creating the tree…"],
      ["commit", "Creating the commit…"],
      ["ref", "Updating the branch…"],
    ] as const) {
      await show({
        phase: { kind: "pushing", prep: prep(), step, done: 0, total: 3 },
      });
      expect(statuses()[1]?.textContent).toBe(words);
    }
  });

  it("F-722 step 3 UX-63: the result has a success note, then Close, View commit and Start a pull request", async () => {
    const p = await show({ last: done(true) });
    const status = statuses()[0] as HTMLElement;
    expect(status.className).toBe("dialog-note is-success has-icon");
    expect(status.querySelector("svg")).not.toBeNull();
    expect(status.textContent).toBe(
      "Pushed to the new branch nf-builder/2026-12-16-2.",
    );
    const actions = () =>
      [...host.querySelectorAll(".push-result-actions > *")] as HTMLElement[];
    expect(actions().map((a) => a.textContent)).toEqual([
      "Close",
      "View commit",
      "Start a pull request",
    ]);
    const [close, view, pr] = actions() as [
      HTMLButtonElement,
      HTMLAnchorElement,
      HTMLAnchorElement,
    ];
    expect(view.className).toBe("btn btn-secondary btn-sm");
    expect(view.target).toBe("_blank");
    expect(view.rel).toContain("noopener");
    expect(pr.className).toBe("btn btn-primary btn-sm");
    expect(pr.href).toContain("/compare/");
    await act(async () => close.click());
    expect(p.onCloseResult).toHaveBeenCalled();
    expect(document.activeElement).toBe(title);

    await show({ last: done(false) });
    expect(statuses()[0]?.textContent).toBe("Pushed to main.");
    expect(actions().map((a) => a.textContent)).toEqual([
      "Close",
      "View commit",
    ]);
    expect(actions()[1]?.className).toBe("btn btn-primary btn-sm");
  });

  it("F-722 IO-18: a push that couldn't be recorded says so under the result", async () => {
    await show({ last: done(false, "Storage is full.") });
    expect(host.querySelector(".dialog-warning")?.textContent).toBe(
      "Pushed, but nf-builder couldn't record it: Storage is full. The next push can't update the imported branch directly, so this page will offer a new branch.",
    );
  });

  it("F-722 step 3 WCAG-2.4.3: a new result takes the focus at its primary link, unless the focus is elsewhere, and never on first mount", async () => {
    await show({ last: done(true) });
    expect(document.activeElement).toBe(document.body);
    await show({ last: null });
    await show({ last: done(true) });
    expect(document.activeElement?.textContent).toBe("Start a pull request");
    await show({ last: null });
    title.focus();
    await show({ last: done(false) });
    expect(document.activeElement).toBe(title);
    await show({ last: null });
    // a field the user is in keeps it, even beside the result
    const field = host.querySelector("textarea") as HTMLTextAreaElement;
    field.focus();
    await show({ last: done(false) });
    expect(document.activeElement).toBe(field);
    await show({ last: null });
    pushButton()?.focus();
    await show({ last: done(false) });
    expect(document.activeElement?.textContent).toBe("View commit");
  });

  it("F-722 step 4 UX-63: Retry pushes again after a failed push and checks again after a failed check", async () => {
    const p = await show({
      phase: { kind: "failed", prep: prep(), problem: problem() },
    });
    expect(alert()?.textContent).toContain("Couldn't reach GitHub");
    await act(async () => button("Retry")?.click());
    expect(p.onPush).toHaveBeenCalledTimes(1);
    expect(p.onCheck).not.toHaveBeenCalled();
    const q = await show({
      phase: {
        kind: "failed",
        prep: null,
        problem: problem({ title: "Couldn't check the changes" }),
      },
    });
    // one message for one cause: the alert says it
    expect(statuses()[1]?.textContent).toBe("");
    await act(async () => button("Retry")?.click());
    expect(q.onCheck).toHaveBeenCalledTimes(1);
  });

  it("F-722 step 4 WCAG-2.4.3 QA-11: Retry hands the focus to the push button, or to the title when there is none to take it", async () => {
    const failed = {
      kind: "failed" as const,
      prep: prep(),
      problem: problem(),
    };
    await show({ phase: failed });
    button("Retry")?.focus();
    await act(async () => button("Retry")?.click());
    await show({
      phase: {
        kind: "pushing",
        prep: prep(),
        step: "blobs",
        done: 0,
        total: 4,
      },
    });
    expect(document.activeElement).toBe(pushButton());

    await show({ phase: { ...failed, prep: null } });
    button("Retry")?.focus();
    await act(async () => button("Retry")?.click());
    await show({ phase: { kind: "loading", prep: null } });
    expect(document.activeElement).toBe(title);
  });

  it("F-722 step 4 UX-63: Retry is off, with its reason, while the push can't start; editing then never moves the focus", async () => {
    const failed = {
      kind: "failed" as const,
      prep: prep(),
      problem: problem(),
    };
    for (const [over, why] of [
      [{ subject: "  " }, "Enter a commit message to retry."],
      [
        { target: "new-branch" as const, branchName: "a b" },
        "Fix the branch name to retry.",
      ],
    ] as const) {
      const p = await show({ phase: failed, form: form(over) });
      const retry = button("Retry") as HTMLButtonElement;
      // off but focusable, so the focus is never lost to the body
      expect(retry.getAttribute("aria-disabled")).toBe("true");
      expect(retry.disabled).toBe(false);
      expect(
        document.getElementById(retry.getAttribute("aria-describedby") ?? "")
          ?.textContent,
      ).toBe(why);
      retry.focus();
      await act(async () => retry.click());
      expect(p.onPush).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(retry);
      const field = host.querySelector("textarea") as HTMLTextAreaElement;
      field.focus();
      await show({ phase: failed, form: form() });
      expect(document.activeElement).toBe(field);
      expect(button("Retry")?.getAttribute("aria-disabled")).toBeNull();
      expect(text()).not.toContain(why);
    }
  });

  it("F-722 step 4 UX-63: a Retry that changes nothing leaves no focus to move at a later edit", async () => {
    const failed = {
      kind: "failed" as const,
      prep: prep(),
      problem: problem(),
    };
    await show({ phase: failed });
    await act(async () => button("Retry")?.click());
    const field = host.querySelector("textarea") as HTMLTextAreaElement;
    field.focus();
    await show({ phase: failed, form: form({ subject: "Other" }) });
    expect(document.activeElement).toBe(field);
  });

  it("F-722 step 4 WCAG-2.4.3: a refused push moves the focus to Branch name only from the body or the push button", async () => {
    const named = form({ target: "new-branch", branchName: "feature/x" });
    const taken = () => ({
      kind: "ready" as const,
      prep: prep(),
      problem: problem({ retry: false, code: "ref-exists" as const }),
    });
    const outside = document.createElement("input");
    document.body.append(outside);
    await show({ form: named });
    for (const field of [
      host.querySelector("textarea") as HTMLTextAreaElement,
      outside,
    ]) {
      field.focus();
      await show({ phase: taken(), form: named });
      expect(document.activeElement).toBe(field);
      await show({ form: named });
    }
    pushButton()?.focus();
    await show({ phase: taken(), form: named });
    expect(document.activeElement).toBe(nameField());
    outside.remove();
  });

  /** A focusable ancestor of the form, which Safari focuses on a button click. */
  const inMain = () => {
    const main = document.createElement("main");
    main.tabIndex = -1;
    document.body.append(main);
    main.append(host);
    main.focus();
    return main;
  };

  it("F-722 step 4 WCAG-2.4.3: a refused push moves the focus to Branch name from a focused ancestor of the form", async () => {
    const named = form({ target: "new-branch", branchName: "feature/x" });
    const main = inMain();
    await show({ form: named });
    await show({
      phase: {
        kind: "ready",
        prep: prep(),
        problem: problem({ retry: false, code: "ref-exists" as const }),
      },
      form: named,
    });
    expect(document.activeElement).toBe(nameField());
    main.replaceWith(host);
  });

  it("F-722 step 3 WCAG-2.4.3: a new result takes the focus from a focused ancestor of the form", async () => {
    const main = inMain();
    await show({ last: null });
    await show({ last: done(true) });
    expect(document.activeElement?.textContent).toBe("Start a pull request");
    main.replaceWith(host);
  });

  it("F-722 step 4 WCAG-2.4.3: the end of a Retry never takes the focus from a field", async () => {
    const failed = {
      kind: "failed" as const,
      prep: prep(),
      problem: problem(),
    };
    await show({ phase: failed });
    await act(async () => button("Retry")?.click());
    const field = host.querySelector("textarea") as HTMLTextAreaElement;
    field.focus();
    await show({ phase: { kind: "ready", prep: prep() } });
    expect(document.activeElement).toBe(field);
  });

  it("F-722 UX-63: a check that fails keeps the last good branch options and the field, with push off and the reason shown", async () => {
    const good = prep();
    const named = form({ target: "new-branch", branchName: "feature/x" });
    await show({ phase: { kind: "ready", prep: good }, form: named });
    const field = nameField();
    field.focus();
    for (const phase of [
      {
        kind: "ready" as const,
        prep: prep({
          check: null,
          checkProblem: problem({ title: "Couldn't check the branch" }),
        }),
      },
      {
        kind: "failed" as const,
        prep: null,
        problem: problem({ title: "Couldn't check the changes" }),
      },
    ]) {
      await show({ phase, form: named, lastGood: good });
      expect(nameField()).toBe(field);
      expect(document.activeElement).toBe(field);
      expect(pushButton()?.disabled).toBe(true);
      expect(alert()?.textContent).toContain("Couldn't check the");
    }
  });

  it("F-722 step 4 UX-63: a repeated keydown from a held key does nothing on Retry or the push button", async () => {
    const repeat = (el: Element, on: boolean, key = "Enter") => {
      const event = new KeyboardEvent("keydown", {
        key,
        repeat: on,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await show({
      phase: { kind: "failed", prep: prep(), problem: problem() },
    });
    for (const el of [button("Retry"), pushButton()]) {
      expect(repeat(el as Element, true)).toBe(true);
      expect(repeat(el as Element, false)).toBe(false);
      // a held Tab must move on; a held Space clicks once, on release
      expect(repeat(el as Element, true, "Tab")).toBe(false);
    }
  });

  it("F-722 step 5 IO-15: signed out, a failed push offers Sign in and no Retry that would push without a token", async () => {
    await show({
      signedIn: false,
      phase: { kind: "failed", prep: prep(), problem: problem() },
    });
    expect(button("Retry")).toBeUndefined();
    expect(button("Sign in to GitHub…")).toBeDefined();
  });

  it("F-722 step 4 UX-63: with nothing to push there are no fields and no push button, and the branch's problem still shows", async () => {
    const p = await show({
      list: list(0),
      phase: {
        kind: "ready",
        prep: movedPrep(),
      },
    });
    expect(statuses()[1]?.textContent).toBe("There are no changes to push.");
    expect(host.querySelector("input, textarea")).toBeNull();
    expect(button("Commit and push 0 files")).toBeUndefined();
    expect(text()).toContain("main has changed on GitHub since this project");
    expect(button("GitHub account…")).toBeDefined();
    expect(p.onPush).not.toHaveBeenCalled();
    const q = await show({
      list: list(0),
      phase: {
        kind: "ready",
        prep: prep({
          check: null,
          checkProblem: problem({
            title: "Sign in to check the branch",
            retry: false,
            signIn: true,
          }),
        }),
      },
    });
    expect(alert()?.textContent).toContain("Sign in to check the branch");
    await act(async () => button("Sign in to GitHub…")?.click());
    expect(q.onSignIn).toHaveBeenCalled();
  });

  it("F-722 UX-63: checking, a failed read and a missing baseline each say so", async () => {
    await show({ phase: { kind: "loading", prep: null } });
    expect(statuses()[1]?.textContent).toBe("Checking the changes…");
    // the list and the fields stay while it checks
    expect(host.querySelector("textarea")).not.toBeNull();
    expect(pushButton()?.disabled).toBe(true);
    const p = await show({ list: { kind: "failed" } });
    expect(statuses()[1]?.textContent).toContain(
      "The changes couldn't be read.",
    );
    await act(async () => button("Retry")?.click());
    expect(p.onRetryChanges).toHaveBeenCalled();
    await show({
      list: { kind: "no-baseline" },
      phase: { kind: "failed", prep: null, problem: problem() },
    });
    expect(statuses()[1]?.textContent).toBe(
      "nf-builder hasn't compared this project with GitHub yet.",
    );
    await show({ phase: { kind: "ready", prep: prep({ adopted: true }) } });
    expect(text()).toContain(
      `Changes are compared with commit ${"a".repeat(7)}. Files deleted before nf-builder tracked changes aren't included.`,
    );
  });

  it("F-722 step 4 IO-17: a branch that moved, was deleted or is a tag disables the direct option and says why", async () => {
    await show({
      phase: { kind: "ready", prep: movedPrep() },
      form: form({ target: "new-branch" }),
    });
    const [direct, fresh] = radios();
    expect(direct?.disabled).toBe(true);
    expect(fresh?.checked).toBe(true);
    expect(
      document.getElementById(
        direct?.getAttribute("aria-describedby") ?? "none",
      )?.textContent,
    ).toContain("main has changed on GitHub");
    expect(nameField().value).toBe("nf-builder/2026-12-16-1");
    await show({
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
      form: form({ target: "new-branch" }),
    });
    expect(text()).toContain("so it has no branch to update.");
    expect(radios()[0]?.closest("label")?.textContent?.trim()).toBe(
      "Commit directly to the imported branch",
    );
    await show({
      phase: {
        kind: "ready",
        prep: prep({
          check: {
            target: {
              kind: "new-branch",
              reason: "branch-gone",
              compareBase: "main",
            },
            head: null,
            branch: "dev",
          },
        }),
      },
      form: form({ target: "new-branch" }),
    });
    expect(text()).toContain("dev no longer exists on GitHub.");
  });

  it("F-722 UX-63: typing and choosing report the edited field", async () => {
    const p = await show();
    await type(
      host.querySelector('input[type="text"]') as HTMLInputElement,
      "Fix it",
    );
    expect(p.onEdit).toHaveBeenLastCalledWith({ subject: "Fix it" });
    await type(host.querySelector("textarea") as HTMLTextAreaElement, "More");
    expect(p.onEdit).toHaveBeenLastCalledWith({ description: "More" });
    await act(async () => radios()[1]?.click());
    expect(p.onEdit).toHaveBeenLastCalledWith({ target: "new-branch" });
    const q = await show({ form: form({ target: "new-branch" }) });
    expect(
      host.querySelector(".push-target label.dialog-field")?.textContent,
    ).toBe("Branch name");
    await type(nameField(), "feature/x");
    expect(q.onEdit).toHaveBeenLastCalledWith({ branchName: "feature/x" });
    await act(async () => button("Commit and push 4 files")?.click());
    expect(q.onPush).toHaveBeenCalled();
  });

  it("F-722 IO-17: an invalid name or a blank message disables the push and marks the field", async () => {
    await show({ form: form({ target: "new-branch", branchName: "a b" }) });
    expect(nameField().getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(
        nameField().getAttribute("aria-describedby") ?? "none",
      )?.textContent,
    ).toBe("A branch name can't contain spaces or control characters.");
    expect(pushButton()?.disabled).toBe(true);
    await show({ form: form({ subject: "  " }) });
    expect(pushButton()?.disabled).toBe(true);
    await show({ form: form({ description: "" }) });
    expect(pushButton()?.disabled).toBe(false);
  });

  it("F-722 step 4 IO-17: a taken name or a refused fast-forward moves the focus to Branch name, but not on first mount", async () => {
    const taken = {
      kind: "ready" as const,
      prep: prep(),
      problem: problem({
        title: "That branch already exists",
        message:
          "A branch named feature/x already exists on GitHub. Choose another name.",
        retry: false,
        code: "ref-exists" as const,
      }),
    };
    const named = form({ target: "new-branch", branchName: "feature/x" });
    await show({ phase: taken, form: named });
    expect(document.activeElement).toBe(document.body);
    expect(nameField().getAttribute("aria-invalid")).toBe("true");
    const described = (nameField().getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContainEqual(
      expect.stringContaining("A branch named feature/x already exists"),
    );
    await show({ form: named });
    await show({ phase: taken, form: named });
    expect(document.activeElement).toBe(nameField());
    nameField().blur();
    await show({
      phase: {
        kind: "ready",
        prep: movedPrep(),
        problem: problem({ retry: false, code: "not-fast-forward" as const }),
      },
      form: named,
    });
    expect(document.activeElement).toBe(nameField());
  });
});
