// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import { linkStore, NEW_LINK } from "../src/github/link-store";
import NotLinked from "../src/github/not-linked";
import { projectStore } from "../src/project/project-store";
import { INITIAL_STATUS, type ProjectMeta } from "../src/workspace/types";

vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ changes: async () => new Promise(() => {}) }),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const project = (id: string, name: string) =>
  ({ id, name }) as unknown as ProjectMeta;
const made = {
  owner: "octo",
  name: "Mine",
  fullName: "octo/Mine",
  defaultBranch: "main",
  private: true,
};

let root: Root;
let host: HTMLElement;
const real = { ...linkStore().getState() };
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
  linkStore().setState({ ...real, sessions: {} });
});

const open = (
  current: ProjectMeta,
  storage: "ready" | "unavailable" = "ready",
) =>
  act(() => {
    projectStore().setState({
      status: {
        ...INITIAL_STATUS,
        storage,
        current,
        projects: [current],
      },
    });
  });
const show = async (mode: "token" | "none" = "token") => {
  await act(async () => {
    githubAccount().setState({ mode, login: mode === "token" ? "octo" : null });
    root.render(<NotLinked />);
  });
};
const session = (id: string, over: Partial<typeof NEW_LINK>) =>
  act(() => {
    linkStore().setState({
      sessions: { [id]: { ...NEW_LINK, ...over } },
    });
  });
const buttons = () => [...host.querySelectorAll("button")];
const button = (name: string) =>
  buttons().find((b) => b.textContent?.trim() === name) as
    | HTMLButtonElement
    | undefined;
const field = (label: string) => {
  const found = [...host.querySelectorAll("label")].find(
    (l) => l.textContent?.replace("*", "") === label,
  );
  return document.getElementById(found?.htmlFor ?? "") as HTMLInputElement;
};
const status = () => host.querySelector('[role="status"]')?.textContent;
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("F-725 the page of a project that isn't linked", () => {
  it("F-725 UX-63 QA-10: ready, it has the form with the login and the project's name, and one submit button", async () => {
    open(project("p", "My pipeline"));
    await show();
    expect(host.querySelector("h3")?.textContent).toBe(
      "Put this project on GitHub",
    );
    expect(host.textContent).toContain(
      "Creates a repository and links this project to it, so you can push changes from here.",
    );
    expect(host.querySelector("form")?.getAttribute("aria-label")).toBe(
      "Create a GitHub repository",
    );
    expect(field("Owner").value).toBe("octo");
    expect(field("Repository name").value).toBe("My-pipeline");
    expect(host.textContent).toContain("Visibility");
    expect(
      host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
    ).toBe(true);
    expect(button("Create repository")?.type).toBe("submit");
    expect(
      button("Create repository")?.getAttribute("aria-disabled"),
    ).toBeNull();
    expect(button("GitHub account…")?.type).toBe("button");
    expect(host.textContent).toContain("Nothing is pushed until you commit.");
    expect(status()).toBe("");
    const submit = vi.fn(async () => {});
    act(() => linkStore().setState({ submit }));
    await act(async () => button("Create repository")?.click());
    expect(submit).toHaveBeenCalledWith("p", {
      enabled: true,
      owner: "octo",
      name: "My-pipeline",
      private: true,
    });
  });

  it("F-725 UX-63: signed out it says so and offers Sign in, and nothing else", async () => {
    open(project("p", "Mine"));
    await show("none");
    expect(host.querySelector("form")).toBeNull();
    expect(host.textContent).toContain(
      "Sign in to GitHub to create a repository.",
    );
    expect(buttons().map((b) => b.textContent?.trim())).toEqual([
      "Sign in to GitHub…",
    ]);
  });

  it("F-725 UX-63 QA-10: busy, the fields are locked, the button keeps the focus and says what is happening", async () => {
    open(project("p", "Mine"));
    await show();
    const primary = button("Create repository") as HTMLButtonElement;
    primary.focus();
    for (const [kind, label, text] of [
      ["creating", "Creating…", "Creating octo/Mine on GitHub…"],
      ["reading", "Linking…", "Reading octo/Mine from GitHub…"],
      ["linking", "Linking…", "Linking this project to octo/Mine…"],
    ] as const) {
      session("p", { phase: { kind, slug: "octo/Mine" } });
      expect(button(label)).toBe(primary);
      expect(document.activeElement).toBe(primary);
      expect(primary.getAttribute("aria-disabled")).toBe("true");
      expect(primary.disabled).toBe(false);
      expect(status()).toBe(text);
      expect(field("Owner").readOnly).toBe(true);
      expect(field("Repository name").readOnly).toBe(true);
    }
  });

  it("F-725 step 3 UX-63: created but not linked, the fields show it, and another repository can be chosen", async () => {
    open(project("p", "Mine"));
    session("p", {
      created: { ...made, name: "kept", fullName: "octo/kept" },
      problem: { message: "Couldn't.", field: null, signIn: false },
      epoch: githubAccount().getState().epoch,
    });
    await show();
    expect(field("Repository name").value).toBe("kept");
    expect(field("Repository name").readOnly).toBe(true);
    expect(status()).toBe(
      "Created octo/kept on GitHub. This project isn't linked to it yet.",
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Couldn't.");
    expect(button("Link this project")?.type).toBe("submit");
    await act(async () => button("Use another repository")?.click());
    expect(button("Create repository")).toBeDefined();
    expect(field("Repository name").readOnly).toBe(false);
    // the user's own click: they go on to what they can now change
    expect(document.activeElement).toBe(field("Repository name"));

    session("p", { created: made });
    await show("none");
    expect(button("Sign in to GitHub…")?.type).toBe("button");
    expect(button("Link this project")).toBeUndefined();
    expect(button("Use another repository")).toBeDefined();
  });

  it("F-725 UX-63: a problem from before the account changed is gone, and typed values stay after a remount", async () => {
    open(project("p", "Mine"));
    await show();
    type(field("Repository name"), "typed");
    session("p", {
      typed: { owner: null, name: "typed", private: false },
      problem: { message: "Old.", field: "name", signIn: false },
      epoch: githubAccount().getState().epoch,
    });
    expect(host.textContent).toContain("Old.");
    act(() =>
      githubAccount().setState({
        epoch: githubAccount().getState().epoch + 1,
      }),
    );
    expect(host.textContent).not.toContain("Old.");
    act(() => root.unmount());
    root = createRoot(host);
    await show();
    expect(field("Repository name").value).toBe("typed");
  });

  it("F-725 UX-63: another project's attempt changes nothing here", async () => {
    open(project("q", "Other"));
    session("p", { phase: { kind: "creating", slug: "octo/Mine" } });
    await show();
    expect(status()).toBe("");
    expect(field("Repository name").value).toBe("Other");
    expect(
      button("Create repository")?.getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("F-725 UX-63 QA-10: without storage the button is off with its reason, and pressing it does nothing", async () => {
    open(project("p", "Mine"), "unavailable");
    await show();
    const primary = button("Create repository") as HTMLButtonElement;
    expect(primary.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(primary.getAttribute("aria-describedby") ?? "")
        ?.textContent,
    ).toBe("This browser can't store projects, so this one can't be linked.");
    const submit = vi.fn(async () => {});
    act(() => linkStore().setState({ submit }));
    await act(async () => primary.click());
    expect(submit).not.toHaveBeenCalled();
  });

  it("F-725 IO-22: a held Enter sends the form once", async () => {
    open(project("p", "Mine"));
    await show();
    for (const el of [field("Owner"), button("Create repository") as Element]) {
      const event = new KeyboardEvent("keydown", {
        key: "Enter",
        repeat: true,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it("F-725 IO-19 UX-63: in a Studio, Owner is filled from GET /user", async () => {
    const client = githubAccount().getState().client;
    githubAccount().setState({
      client: () => ({ user: async () => ({ login: "studio-user" }) }) as never,
    });
    open(project("p", "Mine"));
    await act(async () => {
      githubAccount().setState({ mode: "studio", login: null });
      root.render(<NotLinked />);
    });
    await vi.waitFor(() => expect(field("Owner").value).toBe("studio-user"));
    githubAccount().setState({ client });
  });

  it("F-725 UX-63: a failure after signing out is still said", async () => {
    open(project("p", "Mine"));
    await show("none");
    session("p", {
      problem: { message: "Couldn't.", field: "name", signIn: false },
      epoch: githubAccount().getState().epoch,
    });
    expect(host.querySelector("form")).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Couldn't.");
  });

  it("F-725 UX-63 WCAG-2.4.3: Use another repository while signed out leaves the focus on Sign in", async () => {
    open(project("p", "Mine"));
    session("p", { created: made });
    await show("none");
    const other = button("Use another repository") as HTMLButtonElement;
    other.focus();
    await act(async () => other.click());
    expect(host.querySelector("form")).toBeNull();
    expect(document.activeElement).toBe(button("Sign in to GitHub…"));
  });

  it("F-725 UX-63: Owner and Repository name are in the code font", async () => {
    open(project("p", "Mine"));
    await show();
    expect(field("Owner").classList.contains("mono")).toBe(true);
    expect(field("Repository name").classList.contains("mono")).toBe(true);
  });
});
