// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ImportErrorNote } from "../src/import/import-error-actions";
import type { ImportErrorView } from "../src/import/messages";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: Parameters<ReturnType<typeof createRoot>["render"]>[0]) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createRoot(host).render(node));
  return host;
}

const view: ImportErrorView = {
  title: "Repository not found",
  message: "nf-core/rnaseqq wasn't found on GitHub.",
  actions: ["change-repo", "open-on-github"],
};

describe("F-714 import error note", () => {
  it("F-714 step 4 UX-61 QA-10: the note is a danger alert with an icon, the title and the message; Change repository is a button that calls onChangeRepo; Open on GitHub is a link to the repository with the external icon", () => {
    const onChangeRepo = vi.fn();
    const host = render(
      <ImportErrorNote
        view={view}
        repo="nf-core/rnaseqq"
        onChangeRepo={onChangeRepo}
      />,
    );
    const note = host.querySelector(".dialog-note");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "nf-core/rnaseqq wasn't found",
    );
    expect(note?.className).toContain("dialog-note");
    expect(note?.className).toContain("is-danger");
    expect(note?.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(note?.querySelector(".dialog-note-title")?.textContent).toBe(
      "Repository not found",
    );
    expect(note?.textContent).toContain("nf-core/rnaseqq wasn't found");
    const change = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Change repository",
    );
    expect(change?.className).toContain("btn-secondary");
    expect(change?.className).toContain("btn-sm");
    act(() => change?.click());
    expect(onChangeRepo).toHaveBeenCalledTimes(1);
    const link = host.querySelector("a");
    expect(link?.textContent).toBe("Open on GitHub");
    expect(link?.getAttribute("href")).toBe(
      "https://github.com/nf-core/rnaseqq",
    );
    expect(link?.className).toContain("btn-ghost");
    expect(link?.querySelector("svg")).not.toBeNull();
  });

  it("F-714 step 4 UX-61: an action with nothing to act on is left out", () => {
    const host = render(<ImportErrorNote view={view} repo="" />);
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector("a")).toBeNull();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
});

describe("F-402 import error note sign-in", () => {
  it("F-402 UX-63 IO-10: Sign in to GitHub… is a button that calls onSignIn, and is left out when there is no handler", () => {
    const onSignIn = vi.fn();
    const withSignIn: ImportErrorView = {
      ...view,
      actions: ["change-repo", "sign-in", "open-on-github"],
    };
    const host = render(
      <ImportErrorNote
        view={withSignIn}
        repo="nf-core/rnaseqq"
        onSignIn={onSignIn}
      />,
    );
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Sign in to GitHub…",
    );
    act(() => button?.click());
    expect(onSignIn).toHaveBeenCalledTimes(1);
    const bare = render(<ImportErrorNote view={withSignIn} repo="" />);
    expect(bare.textContent).not.toContain("Sign in to GitHub");
  });
});
