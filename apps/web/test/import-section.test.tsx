// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GithubImportView } from "../src/import/use-github-import";
import { ImportSection } from "../src/project/import-section";
import type { ZipImportView } from "../src/project/zip-import";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => document.body.replaceChildren());

const zip: ZipImportView = {
  state: { status: "empty" },
  choose: () => undefined,
  setIgnore: () => undefined,
  reset: () => undefined,
};
const github: GithubImportView = {
  state: { status: "idle" },
  identity: "",
  repo: "",
  ref: "",
  setRepo: () => undefined,
  setRef: () => undefined,
  setIgnore: () => undefined,
  review: async () => undefined,
  reset: () => undefined,
};

function mount(
  account: Parameters<typeof ImportSection>[0]["account"],
  onSignIn = vi.fn(),
) {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <ImportSection
        view={zip}
        github={github}
        source="github"
        busy={false}
        account={account}
        onSource={() => undefined}
        onSignIn={onSignIn}
      />,
    ),
  );
  return { host, onSignIn };
}

describe("F-402 import section account line", () => {
  it("F-402 IO-10 UX-63: the GitHub source shows the signed-out line with a Sign in to GitHub… button, or Signed in to GitHub as <login>, and has no token field", () => {
    const out = mount({ mode: "none", login: null });
    expect(out.host.textContent).toContain(
      "Public repositories only. Sign in to import a private one.",
    );
    const button = [...out.host.querySelectorAll("button")].find(
      (b) => b.textContent === "Sign in to GitHub…",
    );
    act(() => button?.click());
    expect(out.onSignIn).toHaveBeenCalledWith(button);
    expect(out.host.querySelector('input[type="password"]')).toBeNull();

    const inn = mount({ mode: "token", login: "octocat" });
    expect(inn.host.textContent).toContain("Signed in to GitHub as octocat.");
    expect(inn.host.textContent).not.toContain("Sign in to GitHub…");

    const studio = mount({ mode: "studio", login: null });
    expect(studio.host.textContent).toContain(
      "Using this Studio's GitHub token.",
    );
  });
});
