import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../src/app-shell";
import {
  DeleteProjectDialog,
  ProjectNameDialog,
  showModalOnce,
} from "../src/project/project-dialogs";
import {
  CanvasPlaceholder,
  formatOpening,
  saveLabel,
} from "../src/project/project-status";
import { ProjectSwitcher } from "../src/project/project-switcher";
import { StorageBanner } from "../src/project/storage-banner";
import { AppHeader } from "../src/shell/app-header";
import {
  INITIAL_STATUS,
  type ProjectMeta,
  type WorkspaceStatus,
} from "../src/workspace/types";

const meta = (id: string, name: string): ProjectMeta => ({
  id,
  name,
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
});
const noop = () => undefined;
const switcher = (over: Partial<Parameters<typeof ProjectSwitcher>[0]> = {}) =>
  renderToStaticMarkup(
    <ProjectSwitcher
      projects={[]}
      current={null}
      onOpen={noop}
      onNew={noop}
      onClose={noop}
      onRename={noop}
      onDelete={noop}
      onExport={noop}
      canExport
      onExportAll={noop}
      onAddDocs={noop}
      {...over}
    />,
  );

describe("F-202 project UI", () => {
  it("F-202 IO-01 UX-01: the save state reads Nothing to save without a project, then Saved in this browser, Saving… or Save failed", () => {
    const ok = { status: "saved", error: null } as const;
    expect(saveLabel(false, { status: "saving", error: null })).toBe(
      "Nothing to save",
    );
    expect(saveLabel(true, ok)).toBe("Saved in this browser");
    expect(saveLabel(true, { status: "saving", error: null })).toBe("Saving…");
    expect(saveLabel(true, { status: "failed", error: "full" })).toBe(
      "Save failed",
    );
  });

  it("F-202 UX-01: the switcher shows the open project's name or No project and controls the project panel", () => {
    expect(switcher()).toMatch(/<button[^>]*aria-expanded="false"[^>]*>/);
    expect(switcher()).toContain("No project");
    const html = switcher({ current: meta("a", "Alpha") });
    const id = /aria-controls="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(id).not.toBe("");
    expect(html).toMatch(new RegExp(`<div[^>]*id="${id}"`));
    expect(html).toContain("Alpha");
  });

  it("F-202 UX-01 ADR 0126: the project list (the open one current) is the Open project fly-out and the read-only panel; New, Open project, Rename and Delete follow in order; Rename and Delete are disabled with no project", () => {
    const a = meta("a", "Alpha");
    const b = meta("b", "Beta");
    const html = switcher({
      projects: [b, a],
      current: a,
      initiallyOpen: true,
    });
    const panel = html.slice(html.indexOf("project-panel"));
    // the names are in the fly-out, which isn't open here; read-only shows them flat
    expect(panel).not.toContain("Alpha");
    const flat = switcher({
      projects: [b, a],
      current: a,
      initiallyOpen: true,
      readOnly: true,
    });
    const list = flat.slice(flat.indexOf("project-panel"));
    expect(list.indexOf("Beta")).toBeLessThan(list.indexOf("Alpha"));
    expect(flat).toMatch(/aria-current="true"[^>]*>Alpha</);
    expect(flat).not.toMatch(/aria-current="true"[^>]*>Beta</);
    const order = [
      "New project…",
      "Open project",
      "Rename project…",
      "Delete project…",
    ].map((t) => panel.indexOf(t));
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(order[0]).toBeGreaterThan(-1);
    expect(html).not.toMatch(/disabled=""[^>]*>Rename project…/);
    const empty = switcher({ initiallyOpen: true });
    expect(empty).toMatch(/disabled=""[^>]*>Rename project…/);
    expect(empty).toMatch(/disabled=""[^>]*>Delete project…/);
    expect(empty).not.toMatch(/disabled=""[^>]*>New project…/);
  });

  it("F-202 ADR-0002: the Rename dialog is name-only; the Delete dialog names the project and says what is removed", () => {
    const html = renderToStaticMarkup(
      <ProjectNameDialog
        initialName="Alpha"
        onSubmit={async () => undefined}
        onClose={noop}
      />,
    );
    expect(html).toContain('value="Alpha"');
    expect(html).toContain("Rename project");
    const del = renderToStaticMarkup(
      <DeleteProjectDialog
        project={meta("a", "Alpha")}
        onConfirm={async () => undefined}
        onClose={noop}
      />,
    );
    expect(del).toContain("Delete Alpha?");
    expect(del).toContain(
      "This removes the project and its files from this browser. Export it first if you want to keep a copy. This can&#x27;t be undone.",
    );
  });

  it('F-202 QA-03: the canvas area shows "Opening X: Parsing 3 of 17 files" with a progress bar', () => {
    const status: WorkspaceStatus = {
      ...INITIAL_STATUS,
      storage: "ready",
      opening: {
        project: meta("a", "Sarek"),
        progress: { phase: "parsing", done: 3, total: 17, path: null },
      },
    };
    expect(formatOpening("Sarek", status.opening?.progress ?? null)).toBe(
      "Opening Sarek: Parsing 3 of 17 files",
    );
    const html = renderToStaticMarkup(
      <CanvasPlaceholder status={status} started />,
    );
    expect(html).toContain("Opening Sarek: Parsing 3 of 17 files");
    expect(html).toMatch(/<progress[^>]*max="17"[^>]*value="3"/);
    expect(html).toContain('role="status"');
  });

  it("F-202 QA-03: the opening text names the phase", () => {
    const at = (phase: "loading" | "parsing" | "modelling", done = 12) => ({
      phase,
      done,
      total: 300,
      path: null,
    });
    expect(formatOpening("X", at("parsing"))).toBe(
      "Opening X: Parsing 12 of 300 files",
    );
    expect(formatOpening("X", at("loading"))).toBe(
      "Opening X: Loading 12 of 300 files",
    );
    expect(formatOpening("X", at("modelling", 300))).toBe(
      "Opening X: Modelling…",
    );
    expect(formatOpening("X", null)).toBe("Opening X");
  });

  it("F-202 UX-01 IO-14: the canvas area explains unavailable storage, open errors, an open project and none", () => {
    const base: WorkspaceStatus = { ...INITIAL_STATUS, storage: "ready" };
    const text = (s: WorkspaceStatus) =>
      renderToStaticMarkup(<CanvasPlaceholder status={s} started />);
    expect(
      text({ ...base, storage: "unavailable", storageError: "blocked" }),
    ).toContain("Projects can&#x27;t be stored in this browser: blocked");
    expect(
      text({
        ...base,
        storage: "starting",
        storageError: "Close other nf-builder tabs to finish updating.",
      }),
    ).toContain("Close other nf-builder tabs to finish updating.");
    expect(
      text({
        ...base,
        openError: { project: meta("a", "Alpha"), message: "broken" },
      }),
    ).toContain("Couldn&#x27;t open Alpha: broken");
    expect(text({ ...base, current: meta("a", "Alpha") })).toContain(
      "No workflow open",
    );
    expect(text(base)).toContain("No project open");
  });

  it("F-714 step 4 UX-01: before the app has started the canvas area says Starting…, not No project open", () => {
    const html = renderToStaticMarkup(
      <CanvasPlaceholder status={INITIAL_STATUS} started={false} />,
    );
    expect(html).toContain("Starting…");
    expect(html).not.toContain("No project open");
  });

  it("F-713 step 2 IO-03: the storage banner shows the warning only when there is one, and the persistence note quietly", () => {
    const banner = (props: Partial<Parameters<typeof StorageBanner>[0]>) =>
      renderToStaticMarkup(
        <StorageBanner
          usage={null}
          persistenceRefused={false}
          framed={false}
          onBackUp={noop}
          onDismiss={noop}
          {...props}
        />,
      );
    expect(banner({})).toBe("");
    const warned = banner({
      usage: { usage: 85, quota: 100, fraction: 0.85 },
    });
    expect(warned).toMatch(/role="alert"[^>]*>Storage 85% full</);
    expect(warned).toContain("Back up all projects");
    expect(warned).toContain("Hide storage notice");
    expect(renderToStaticMarkup(<AppShell />)).not.toContain("Storage ");
    const refused = banner({ persistenceRefused: true });
    expect(refused).toContain(
      "This browser may clear these projects when it needs space.",
    );
    expect(refused).toContain('class="storage-note"');
    expect(refused).not.toContain('role="alert"');
    expect(refused).not.toContain("separate");
  });

  it("F-202 ADR-0044 F-713: in a frame the note adds that projects are separate from nf-builder in its own tab; read-only offers no backup", () => {
    const html = renderToStaticMarkup(
      <StorageBanner
        usage={null}
        persistenceRefused
        framed
        onBackUp={null}
        onDismiss={noop}
      />,
    );
    expect(html).toContain(
      "kept separate from nf-builder opened in its own tab",
    );
    expect(html).not.toContain("Back up all projects");
  });

  it("F-202 QA-10: the header exposes the save error as visually hidden text", () => {
    const html = renderToStaticMarkup(
      <AppHeader
        languageVersions={["26.10"]}
        projectControls={null}
        saveLabel="Save failed"
        saved={false}
        saveFailed="disk full"
        history={null}
        onNewProject={noop}
        onExport={noop}
        onExportNow={noop}
        canExport={false}
      />,
    );
    expect(html).toMatch(/class="visually-hidden"[^>]*>[^<]*disk full/);
  });

  it("F-202 QA-10: a dialog that opens twice (StrictMode) is shown once and never closed by its own cleanup", () => {
    const dialog = {
      open: false,
      showModal: vi.fn(),
      close: vi.fn(),
      querySelector: () => null,
      hasAttribute: () => false,
      focus: vi.fn(),
    };
    dialog.showModal.mockImplementation(() => {
      dialog.open = true;
    });
    showModalOnce(dialog as unknown as HTMLDialogElement);
    showModalOnce(dialog as unknown as HTMLDialogElement);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.close).not.toHaveBeenCalled();
  });
});

describe("F-406 project panel export all", () => {
  it("F-406 IO-04: the switcher offers Export all projects… after Delete, disabled with no projects", () => {
    const a = meta("a", "Alpha");
    const html = switcher({
      projects: [a],
      current: null,
      initiallyOpen: true,
    });
    const panel = html.slice(html.indexOf("project-panel"));
    expect(panel.indexOf("Export all projects…")).toBeGreaterThan(
      panel.indexOf("Delete project…"),
    );
    expect(html).not.toMatch(/disabled=""[^>]*>Export all projects…/);
    expect(switcher({ initiallyOpen: true })).toMatch(
      /disabled=""[^>]*>Export all projects…/,
    );
  });

  it("F-406 ADR-0056: not in read-only", () => {
    expect(
      switcher({ readOnly: true, projects: [meta("a", "a")] }),
    ).not.toContain("Export all projects");
  });
});

describe("F-703 read-only project panel", () => {
  it("F-703 UX-04: the read-only project panel lists stored projects with no New, Rename or Delete, and says when there are none", () => {
    const listed = switcher({
      readOnly: true,
      projects: [meta("a", "a"), meta("b", "b")],
      current: meta("a", "a"),
    });
    expect(listed).toContain(">a</button>");
    expect(listed).toContain(">b</button>");
    for (const gone of ["New project", "Rename project", "Delete project"])
      expect(listed).not.toContain(gone);
    expect(listed).not.toContain("project-actions");
    const none = switcher({ readOnly: true });
    expect(none).toContain("No projects in this browser.");
    expect(switcher()).not.toContain("No projects in this browser.");
  });
});
