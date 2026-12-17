// @vitest-environment jsdom
import { TOKEN_PAGE_URL } from "@nf-builder/sources/github";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { controlView } from "../src/github/control-view";
import {
  GithubAccountDialog,
  type GithubAccountDialogProps,
} from "../src/github/github-account-dialog";
import { GithubAccountButton } from "../src/github/github-control";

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

const base = (): GithubAccountDialogProps => ({
  mode: "none",
  login: null,
  remembered: false,
  studioHint: false,
  canRemember: true,
  rememberFailed: null,
  onSignIn: vi.fn(async () => undefined),
  onSignOut: vi.fn(async () => undefined),
  onClose: vi.fn(),
});
const show = async (over: Partial<GithubAccountDialogProps> = {}) => {
  const props = { ...base(), ...over };
  await act(async () => root.render(<GithubAccountDialog {...props} />));
  return props;
};
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);

describe("F-402 GitHub account dialog", () => {
  it("F-402 UX-63 IO-15: signed out, the dialog has a password field named Personal access token, an unticked Remember on this device, a link to GitHub's token page, and Cancel and Sign in", async () => {
    await show();
    expect(host.querySelector("h2")?.textContent).toBe("GitHub account");
    const field = host.querySelector<HTMLInputElement>(
      'input[type="password"]',
    );
    expect(field?.closest("label")?.textContent).toContain(
      "Personal access token",
    );
    expect(field?.getAttribute("autocomplete")).toBe("off");
    const remember = host.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(remember?.closest("label")?.textContent).toContain(
      "Remember on this device",
    );
    expect(remember?.checked).toBe(false);
    expect(remember?.disabled).toBe(false);
    const link = host.querySelector("a");
    expect(link?.textContent).toBe("Create a token on GitHub");
    expect(link?.getAttribute("href")).toBe(TOKEN_PAGE_URL);
    expect(TOKEN_PAGE_URL).toBe(
      "https://github.com/settings/personal-access-tokens/new?name=nf-builder&description=Sync%20Nextflow%20pipelines%20from%20nf-builder&contents=write&workflows=write&repository_creation=write",
    );
    expect(button("Cancel")).toBeDefined();
    expect(button("Sign in")?.getAttribute("type")).toBe("submit");
  });

  it("F-413 step 5 IO-15 UX-63: the token help asks for Contents, Workflows and Repository creation: Read and write, says Repository creation is needed only to create new repositories, never mentions Administration, and links the prefilled token page in a new tab", async () => {
    await show();
    const help = host.querySelector("p.muted");
    const text = help?.textContent ?? "";
    expect(text).toContain("Contents, Workflows and Repository creation");
    expect(text).toContain("Read and write");
    expect(text).toMatch(
      /Repository creation is needed only to create new repositories/,
    );
    expect(text).not.toMatch(/administration/i);
    const link = help?.querySelector("a");
    expect(link?.getAttribute("href")).toBe(TOKEN_PAGE_URL);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noreferrer");
  });

  it("F-402 UX-63 IO-15: submitting passes the token and the Remember choice, clears the field, and shows a failure inline", async () => {
    const onSignIn = vi
      .fn<GithubAccountDialogProps["onSignIn"]>()
      .mockRejectedValueOnce(new Error("GitHub didn't accept that token."))
      .mockResolvedValue(undefined);
    await show({ onSignIn });
    const field = host.querySelector<HTMLInputElement>(
      'input[type="password"]',
    ) as HTMLInputElement;
    const type = async (text: string) => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      await act(async () => {
        set?.call(field, text);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const submit = () =>
      act(async () => {
        host
          .querySelector("form")
          ?.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          );
      });
    await type("secret-token");
    await submit();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "GitHub didn't accept that token.",
    );
    await act(async () =>
      host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click(),
    );
    await submit();
    expect(onSignIn).toHaveBeenLastCalledWith("secret-token", true);
    expect(field.value).toBe("");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("F-402 UX-63: signed in, it shows Signed in as <login>, whether the token is remembered, and Sign out, with no field", async () => {
    const props = await show({ mode: "token", login: "octocat" });
    expect(host.querySelector("input")).toBeNull();
    expect(host.textContent).toContain("Signed in as octocat.");
    expect(host.textContent).toContain("Held until you reload this page.");
    act(() => button("Sign out")?.click());
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
    await show({ mode: "token", login: "octocat", remembered: true });
    expect(host.textContent).toContain("Remembered on this device.");
  });

  it("F-402 ADR-0115 UX-63: in studio mode it says Using this Studio's GitHub token, with no field and no Sign out", async () => {
    await show({ mode: "studio" });
    expect(host.textContent).toContain("Using this Studio's GitHub token.");
    expect(host.querySelector("input")).toBeNull();
    expect(button("Sign out")).toBeUndefined();
  });

  it("F-412 ADR-0116: with studioHint the signed-out dialog keeps its token field and adds the GITHUB_TOKEN secret hint", async () => {
    await show({ studioHint: true });
    expect(host.querySelector('input[type="password"]')).not.toBeNull();
    expect(host.textContent).toContain(
      "Add a GITHUB_TOKEN user secret to this Studio to use your GitHub account without pasting a token.",
    );
    await show({ studioHint: false });
    expect(host.textContent).not.toContain("GITHUB_TOKEN");
  });

  it("F-402 IO-15 ADR-0044: Remember is disabled with a note when storage is unavailable", async () => {
    await show({ canRemember: false });
    const remember = host.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(remember?.disabled).toBe(true);
    expect(host.textContent).toContain("storage isn't available");
  });

  it("F-402 UX-63 WCAG-2.5.3: the header button shows Connect GitHub or the login with the GitHub mark, and its accessible name contains the visible text", () => {
    const render = (login: string | null) => {
      act(() =>
        root.render(
          <GithubAccountButton
            view={controlView({
              projectId: null,
              source: null,
              mode: login === null ? "none" : "token",
              login,
              changes: null,
              remote: null,
            })}
            onOpen={() => undefined}
          />,
        ),
      );
      return host.querySelector("button") as HTMLButtonElement;
    };
    const out = render(null);
    expect(out.textContent).toBe("Connect GitHub");
    expect(out.querySelector("svg")?.getAttribute("data-icon")).toBe("github");
    expect(out.getAttribute("aria-label")).toBe(
      "Connect GitHub: GitHub account (signed out). Opens the GitHub account dialog.",
    );
    const inn = render("octocat");
    expect(inn.textContent).toBe("octocat");
    expect(inn.getAttribute("aria-label")).toBe(
      "GitHub account (signed in as octocat). Opens the GitHub account dialog.",
    );
  });
});
