// @vitest-environment jsdom
// A project created with a new repository lands on the GitHub page (F-722, F-413, ADR 0125).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubSync } from "../src/github/sync-store";
import { ProjectDialogs } from "../src/project/project-controls";
import { projectStore } from "../src/project/project-store";
import { pageStore } from "../src/shell/page-store";

const dialog = vi.hoisted(() => ({
  onCreate: null as null | ((r: object, s: AbortSignal) => Promise<void>),
  onClose: null as null | (() => void),
}));
vi.mock("../src/project/new-project-dialog", () => ({
  NewProjectDialog: (p: {
    onCreate: (r: object, s: AbortSignal) => Promise<void>;
    onClose: () => void;
  }) => {
    dialog.onCreate = p.onCreate;
    dialog.onClose = p.onClose;
    return <button type="button">in the dialog</button>;
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let title: HTMLElement;
let opener: HTMLElement;
beforeEach(() => {
  title = document.createElement("h2");
  title.id = "page-title";
  title.tabIndex = -1;
  opener = document.createElement("button");
  host = document.createElement("div");
  document.body.append(title, opener, host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  for (const el of [host, title, opener]) el.remove();
  projectStore().setState({ dialog: null, opener: null });
  githubSync().setState({ createdWithRepo: new Set<string>() });
  pageStore.getState().reset();
});

const create = async (request: object) => {
  projectStore().setState({ create: async () => "p" });
  await act(async () => root.render(<ProjectDialogs />));
  await act(async () =>
    projectStore().setState({
      dialog: { kind: "new", route: "blank" },
      opener,
    }),
  );
  await act(async () => {
    await dialog.onCreate?.(request, new AbortController().signal);
  });
  await act(async () => dialog.onClose?.());
};

describe("F-722 F-413 landing", () => {
  it("F-722 F-413 step 1 UX-63 WCAG-2.4.3: a project created with a repository opens the GitHub page with the focus at its title", async () => {
    await create({ name: "P", github: { repo: "o/n" } });
    expect(githubSync().getState().createdWithRepo.has("p")).toBe(true);
    expect(pageStore.getState().page).toBe("github");
    expect(document.activeElement).toBe(title);
  });

  it("F-722 UX-63: any other project stays on Workflow and the focus returns to what opened the dialog", async () => {
    await create({ name: "P" });
    expect(pageStore.getState().page).toBe("workflow");
    expect(document.activeElement).toBe(opener);
  });
});
