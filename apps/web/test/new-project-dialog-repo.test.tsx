// @vitest-environment jsdom
import type { TemplateList } from "@nf-builder/engine";
import {
  type CreatedRepository,
  GithubError,
} from "@nf-builder/sources/github";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NewProjectDialog,
  type NewProjectDialogProps,
  type NewProjectRequest,
} from "../src/project/new-project-dialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const list: TemplateList = {
  version: "26.10",
  blank: { id: "blank", name: "Blank", description: "Nothing yet." },
  templates: [
    {
      id: "hello-world",
      name: "Hello world",
      description: "Says hello.",
      files: 5,
      processes: 1,
    },
  ],
};
const created: CreatedRepository = {
  owner: "octo",
  name: "Untitled-project",
  fullName: "octo/Untitled-project",
  defaultBranch: "main",
  private: true,
};
const zip = {
  state: { status: "empty" } as const,
  choose: () => undefined,
  setIgnore: () => undefined,
  reset: () => undefined,
};
const github = {
  state: { status: "idle" } as const,
  repo: "",
  ref: "",
  setRepo: () => undefined,
  setRef: () => undefined,
  setIgnore: () => undefined,
  review: async () => undefined,
  reset: () => undefined,
};

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const mount = (over: Partial<NewProjectDialogProps> = {}) => {
  const props = {
    useZipImport: () => zip,
    useGithubImport: () => github,
    onImportGithub: async () => undefined,
    languageVersions: ["26.10"],
    useTemplates: () => ({
      state: { status: "ready", list } as const,
      reload: () => undefined,
    }),
    initialRoute: "blank",
    onCreate: async () => undefined,
    onRestore: async () => undefined,
    onClose: () => undefined,
    account: { mode: "token", login: "octo" },
    onCreateRepository: async () => created,
    ...over,
  } satisfies NewProjectDialogProps;
  act(() => root.render(<NewProjectDialog {...props} />));
};
const field = (label: string) =>
  [...host.querySelectorAll("label")]
    .filter((l) => l.textContent?.startsWith(label))
    .map((l) =>
      l.htmlFor === ""
        ? (l.querySelector("input") as HTMLInputElement)
        : (host.querySelector(`#${CSS.escape(l.htmlFor)}`) as HTMLInputElement),
    )[0] as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const tick = (label: string) => act(() => field(label)?.click());
const submit = async () => {
  await act(async () => {
    host
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
};

describe("F-413 Create a GitHub repository in the dialog", () => {
  it("F-413 step 1 UX-60 QA-10: ticked, the option shows labelled Owner (the signed-in login), Repository name (from the project name) and Private (ticked); the name follows the project name until it is edited", () => {
    mount();
    expect(field("Owner")).toBeUndefined();
    tick("Create a GitHub repository");
    expect(field("Owner").value).toBe("octo");
    expect(field("Repository name").value).toBe("Untitled-project");
    expect(field("Private").checked).toBe(true);
    type(field("Name"), "My pipeline");
    expect(field("Repository name").value).toBe("My-pipeline");
    type(field("Repository name"), "custom");
    type(field("Name"), "Other");
    expect(field("Repository name").value).toBe("custom");
  });

  it("F-413 step 4 UX-60: signed out, the Sign in to GitHub… button calls onSignIn with that button; signing in enables the option and fills Owner", () => {
    const onSignIn = vi.fn();
    mount({ account: { mode: "none", login: null }, onSignIn });
    expect(field("Create a GitHub repository").disabled).toBe(true);
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Sign in to GitHub…",
    ) as HTMLButtonElement;
    act(() => button.click());
    expect(onSignIn).toHaveBeenCalledWith(button);
    mount({ account: { mode: "token", login: "octo" }, onSignIn });
    expect(field("Create a GitHub repository").disabled).toBe(false);
    tick("Create a GitHub repository");
    expect(field("Owner").value).toBe("octo");
  });

  it("F-413 UX-60 IO-19: in a Studio Owner starts empty and required, and is filled from onResolveOwner when the option is ticked; a null answer leaves it empty", async () => {
    const resolve = vi.fn(async () => "studio-user");
    mount({
      account: { mode: "studio", login: null },
      onResolveOwner: resolve,
    });
    expect(field("Create a GitHub repository").disabled).toBe(false);
    tick("Create a GitHub repository");
    expect(field("Owner").required).toBe(true);
    await flush();
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(field("Owner").value).toBe("studio-user");
    act(() => root.unmount());
    root = createRoot(host);
    mount({
      account: { mode: "studio", login: null },
      onResolveOwner: async () => null,
    });
    tick("Create a GitHub repository");
    await flush();
    expect(field("Owner").value).toBe("");
  });

  it("F-413 step 1 IO-22: Create project calls onCreateRepository with {owner, name, private} first, then onCreate with the created repository", async () => {
    const calls: string[] = [];
    const onCreateRepository = vi.fn(async () => {
      calls.push("repo");
      return created;
    });
    const onCreate = vi.fn(async (_request: NewProjectRequest) => {
      calls.push("create");
    });
    mount({ onCreateRepository, onCreate });
    tick("Create a GitHub repository");
    await submit();
    expect(onCreateRepository).toHaveBeenCalledWith(
      { owner: "octo", name: "Untitled-project", private: true },
      expect.any(AbortSignal),
    );
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Untitled project", github: created }),
      expect.any(AbortSignal),
    );
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty("repository");
    expect(calls).toEqual(["repo", "create"]);
  });

  it("F-413 step 3 IO-22: when onCreateRepository rejects with repo-exists the dialog stays open with the message on Repository name, aria-invalid set, and onCreate is not called; a refusal sits on Owner", async () => {
    const onCreate = vi.fn(async () => undefined);
    const onClose = vi.fn();
    const reject = vi.fn(async () => {
      throw new GithubError("repo-exists", "exists", { status: 422 });
    });
    mount({ onCreateRepository: reject, onCreate, onClose });
    tick("Create a GitHub repository");
    await submit();
    expect(onCreate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    const name = field("Repository name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    const message = host.querySelector(`#${CSS.escape(name.id)}-error`);
    expect(message?.textContent).toContain(
      "octo/Untitled-project already exists",
    );
    expect(message?.getAttribute("role")).toBe("alert");
    // the problem shows once, not also as the dialog's alert
    expect(host.querySelector(".dialog-error")).toBeNull();
    // the button is usable again
    expect(
      (host.querySelector("button[type=submit]") as HTMLButtonElement).disabled,
    ).toBe(false);
    act(() => root.unmount());
    root = createRoot(host);
    mount({
      onCreateRepository: async () => {
        throw new GithubError("repo-create-refused", "no", { status: 403 });
      },
      onCreate,
      onClose,
    });
    tick("Create a GitHub repository");
    await submit();
    const owner = field("Owner");
    expect(owner.getAttribute("aria-invalid")).toBe("true");
    expect(
      host.querySelector(`#${CSS.escape(owner.id)}-error`)?.textContent,
    ).toContain("Repository creation");
  });

  it("F-413 IO-22: after the repository was created but onCreate failed, the fields are read-only and Create project calls onCreate again without creating the repository again", async () => {
    const onCreateRepository = vi.fn(async () => created);
    const onCreate = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("Created octo/x on GitHub, but couldn't read it yet."),
      )
      .mockResolvedValueOnce(undefined);
    mount({ onCreateRepository, onCreate });
    tick("Create a GitHub repository");
    await submit();
    expect(host.querySelector(".dialog-error")?.textContent).toContain(
      "couldn't read it yet",
    );
    expect(field("Owner").readOnly).toBe(true);
    expect(field("Repository name").readOnly).toBe(true);
    expect(field("Create a GitHub repository").disabled).toBe(true);
    expect(host.textContent).toContain(
      "Created octo/Untitled-project on GitHub.",
    );
    await submit();
    expect(onCreateRepository).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(onCreate.mock.calls[1]?.[0]).toMatchObject({ github: created });
  });

  it("F-413 IO-22 UX-60: after the repository was created and the read failed, switching to Import (zip) and creating sends no github link (ADR 0125 points 1 and 8)", async () => {
    const onCreate = vi
      .fn()
      .mockRejectedValueOnce(new Error("couldn't read it yet."))
      .mockResolvedValueOnce(undefined);
    const readyZip = {
      ...zip,
      state: {
        status: "ready",
        name: "x.zip",
        id: "stage-1",
        ignore: "",
        updating: false,
        backup: null,
        summary: {
          source: "x.zip",
          stripped: "x",
          files: 1,
          bytes: 10,
          skipped: [],
          ignore: "",
          ignoreProblems: [],
        },
      } as never,
    };
    mount({ onCreate, useZipImport: () => readyZip });
    tick("Create a GitHub repository");
    await submit();
    expect(onCreate).toHaveBeenCalledTimes(1);
    act(() => (field("Import") ?? field("Import (zip)"))?.click());
    await submit();
    await submit();
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(onCreate.mock.calls[1]?.[0]).not.toHaveProperty("github");
  });

  it("F-413 UX-60: when onCreate is cancelled with an AbortError the dialog shows no alert and is not closed by the stale run", async () => {
    const onClose = vi.fn();
    const onCreate = vi
      .fn()
      .mockRejectedValue(new DOMException("closed", "AbortError"));
    mount({ onCreate, onClose });
    await submit();
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(host.querySelector(".dialog-error")?.textContent ?? "").toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("F-413 UX-60: an invalid repository name stops Create project on that field before anything is created", async () => {
    const onCreateRepository = vi.fn(async () => created);
    mount({ onCreateRepository });
    tick("Create a GitHub repository");
    type(field("Repository name"), "bad name");
    await submit();
    expect(onCreateRepository).not.toHaveBeenCalled();
    expect(field("Repository name").getAttribute("aria-invalid")).toBe("true");
  });

  it("F-413 UX-60: closing the dialog while onCreate reads the repository aborts the signal onCreate received; while it reads, the live region says Reading <owner/name> from GitHub…", async () => {
    let signal: AbortSignal | undefined;
    const onCreate = vi.fn(
      (_request: NewProjectRequest, s: AbortSignal) =>
        new Promise<void>(() => {
          signal = s;
        }),
    );
    mount({ onCreate });
    tick("Create a GitHub repository");
    // the read never ends, so the submit helper (which waits for it) can't be awaited
    act(() => {
      host
        .querySelector("form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    await flush();
    expect(
      [...host.querySelectorAll("[role=status]")].map((p) => p.textContent),
    ).toContain("Reading octo/Untitled-project from GitHub…");
    expect(signal?.aborted).toBe(false);
    act(() => root.unmount());
    root = createRoot(host);
    expect(signal?.aborted).toBe(true);
  });

  it("F-413 UX-60: once the repository is created, Owner, Repository name and Private come from it, not from the project name, and a retry skips the repository validation", async () => {
    const onCreateRepository = vi.fn(async () => created);
    const onCreate = vi
      .fn()
      .mockRejectedValueOnce(new Error("couldn't read it yet"))
      .mockResolvedValueOnce(undefined);
    mount({ onCreateRepository, onCreate });
    tick("Create a GitHub repository");
    await submit();
    type(field("Name"), "é ü");
    expect(field("Repository name").value).toBe("Untitled-project");
    expect(field("Owner").value).toBe("octo");
    expect(field("Private").checked).toBe(true);
    await submit();
    expect(onCreateRepository).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(onCreate.mock.calls[1]?.[0]).toMatchObject({ github: created });
  });

  it("F-413 UX-60: after a 401 outside a Studio, the option shows the message with a Sign in to GitHub… button that calls onSignIn; in a Studio there is no button", async () => {
    const onSignIn = vi.fn();
    const onCreate = vi.fn(async () => undefined);
    const refuse = async () => {
      throw new GithubError("unauthorized", "no", { status: 401 });
    };
    mount({ onCreateRepository: refuse, onCreate, onSignIn });
    tick("Create a GitHub repository");
    await submit();
    expect(onCreate).not.toHaveBeenCalled();
    const alert = host.querySelector(".create-repo-fields [role=alert]");
    expect(alert?.textContent).toContain("GitHub didn't accept the token.");
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Sign in to GitHub…",
    ) as HTMLButtonElement;
    act(() => button.click());
    expect(onSignIn).toHaveBeenCalledWith(button);
    act(() => root.unmount());
    root = createRoot(host);
    mount({
      account: { mode: "studio", login: "octo" },
      onCreateRepository: refuse,
      onCreate,
      onSignIn,
    });
    tick("Create a GitHub repository");
    await submit();
    expect(
      [...host.querySelectorAll("button")].some(
        (b) => b.textContent === "Sign in to GitHub…",
      ),
    ).toBe(false);
    expect(host.querySelector(".dialog-error")?.textContent).toContain(
      "GitHub didn't accept the token.",
    );
  });

  it("F-413 UX-60: a rejected repository shows as the dialog's alert, and on Repository name only when GitHub's errors[] names the name field", async () => {
    mount({
      onCreateRepository: async () => {
        throw new GithubError("rejected", "x", { remoteMessage: "Try again" });
      },
    });
    tick("Create a GitHub repository");
    await submit();
    expect(host.querySelector(".dialog-error")?.textContent).toBe(
      "GitHub refused the repository: Try again. Nothing was created.",
    );
    expect(field("Repository name").getAttribute("aria-invalid")).not.toBe(
      "true",
    );
    act(() => root.unmount());
    root = createRoot(host);
    mount({
      onCreateRepository: async () => {
        throw new GithubError("rejected", "x", {
          remoteMessage: "Too long.",
          remoteField: "name",
        });
      },
    });
    tick("Create a GitHub repository");
    await submit();
    expect(field("Repository name").getAttribute("aria-invalid")).toBe("true");
  });

  it("F-413 QA-10: signed out, the checkbox is described by the hint too; the Created … on GitHub. live region is in the page from the start, empty until the repository exists", async () => {
    mount({ account: { mode: "none", login: null } });
    const box = field("Create a GitHub repository");
    const hint = [...host.querySelectorAll("p")].find((p) =>
      p.textContent?.startsWith("Sign in to GitHub to create"),
    );
    expect(hint?.id).toBeTruthy();
    expect(box.getAttribute("aria-describedby")?.split(" ")).toContain(
      hint?.id,
    );
    act(() => root.unmount());
    root = createRoot(host);
    mount({
      onCreate: async () => {
        throw new Error("later");
      },
    });
    const live = () =>
      [...host.querySelectorAll("p[role=status]")].filter(
        (p) => p.closest(".dialog-option") !== null,
      )[0] as HTMLElement;
    const before = live();
    expect(before.textContent).toBe("");
    tick("Create a GitHub repository");
    await submit();
    expect(live()).toBe(before);
    expect(before.textContent).toBe("Created octo/Untitled-project on GitHub.");
  });
});
