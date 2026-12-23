// The connected project switcher and whichever dialog is open (F-202, F-203, F-714). The dialog state is in the store, so
// the welcome header's New project… button and the welcome page open the dialogs too: `ProjectDialogs` is mounted once
// by the shell, outside the header, in both layouts; `ProjectSwitcherHost` is the builder header's switcher.
import { installedPackVersions } from "@nf-builder/engine";
import { createRef, type JSX, useEffect, useRef } from "react";
import { getEngine } from "../engine/engine-client";
import { githubAccount, useGithubAccount } from "../github/account-store";
import {
  type CreateRepoDeps,
  createRemoteRepository,
  resolveOwner,
} from "../github/create-repo-flow";
import { githubSync } from "../github/sync-store";
import { BackupReportDialog } from "../import/backup-summary";
import { ImportReportDialog } from "../import/import-report-dialog";
import { useGithubImport } from "../import/use-github-import";
import { RegenerateDialog } from "../metro/regenerate-dialog";
import { useReadOnly } from "../read-only/read-only-store";
import { pageStore } from "../shell/page-store";
import { ExportAllDialog } from "./export-all-dialog";
import { ExportDialog } from "./export-dialog";
import { focusTarget } from "./focus-target";
import { NewProjectDialog } from "./new-project-dialog";
import { DeleteProjectDialog, ProjectNameDialog } from "./project-dialogs";
import { useProjects } from "./project-store";
import { ProjectSwitcher } from "./project-switcher";
import { useTemplates } from "./templates";
import { useZipImport } from "./zip-import";

const languageVersions = installedPackVersions();

const repoDeps: CreateRepoDeps = {
  client: () => githubAccount().getState().client(),
  login: () => githubAccount().getState().login,
};

async function previewMetro() {
  const result = await getEngine().metroPreview();
  if ("ok" in result) throw new Error(result.message);
  return result;
}

/** The switcher's button: a dialog gives focus back to it when the element that opened the dialog has left the page. */
const switcherButton = createRef<HTMLButtonElement>();

/**
 * Set when the New project dialog's project opens on the GitHub page. Outside the component, because creating from the
 * welcome page swaps the shell's layout and mounts `ProjectDialogs` afresh.
 */
let landed = false;

/** The builder header's project switcher. */
export function ProjectSwitcherHost(): JSX.Element {
  const readOnly = useReadOnly();
  const status = useProjects((s) => s.status);
  const open = useProjects((s) => s.open);
  const closeProject = useProjects((s) => s.closeProject);
  const showDialog = useProjects((s) => s.showDialog);
  const newRoute = useProjects((s) => s.newRoute);
  return (
    <ProjectSwitcher
      projects={status.projects}
      current={status.current}
      buttonRef={switcherButton}
      readOnly={readOnly}
      disabled={status.storage !== "ready"}
      onOpen={(id) => void open(id).catch(() => undefined)} // the status carries `openError`
      onNew={() => showDialog({ kind: "new", route: newRoute })}
      onClose={() => void closeProject().catch(() => undefined)}
      onRename={() => showDialog({ kind: "rename" })}
      onDelete={() => showDialog({ kind: "delete" })}
      onExport={() => showDialog({ kind: "export" })}
      canExport={status.current !== null && status.opening === null}
      onExportAll={() => showDialog({ kind: "export-all" })}
    />
  );
}

/** Whichever project dialog is open, and the focus that returns to the element that opened it. */
export function ProjectDialogs(): JSX.Element {
  const readOnly = useReadOnly();
  const status = useProjects((s) => s.status);
  const opener = useProjects((s) => s.opener);
  const dialog = useProjects((s) => s.dialog);
  const create = useProjects((s) => s.create);
  const importGithub = useProjects((s) => s.importGithub);
  const importReport = useProjects((s) => s.importReport);
  const closeImportReport = useProjects((s) => s.closeImportReport);
  const restoreBackup = useProjects((s) => s.restoreBackup);
  const backupReport = useProjects((s) => s.backupReport);
  const closeBackupReport = useProjects((s) => s.closeBackupReport);
  const rename = useProjects((s) => s.rename);
  const remove = useProjects((s) => s.remove);
  const exportProject = useProjects((s) => s.exportProject);
  const exportAll = useProjects((s) => s.exportAll);
  const regenerateMetroMap = useProjects((s) => s.regenerateMetroMap);
  const setNewRoute = useProjects((s) => s.setNewRoute);
  const closeDialog = useProjects((s) => s.closeDialog);
  const accountMode = useGithubAccount((s) => s.mode);
  const accountLogin = useGithubAccount((s) => s.login);
  // a dialog's own unmount can't restore focus, so put it back on the element that opened it once the dialog has gone
  // (WCAG 2.4.3). The store recorded that element when the dialog was requested, before the dialog took focus; if it has
  // left the page, the switcher's button gets focus.
  const shown = useRef(false);
  useEffect(() => {
    if (dialog === null && shown.current) {
      // on the welcome page there is no switcher: a deleted row's bin is gone, so the heading takes the focus
      // the page's own focus call found its title behind the dialog, so it is given here (F-413)
      if (landed) document.getElementById("page-title")?.focus();
      else
        focusTarget(
          opener,
          switcherButton.current ?? document.getElementById("welcome-title"),
        )?.focus();
      landed = false;
    }
    shown.current = dialog !== null;
  }, [dialog, opener]);
  const { current } = status;
  // Delete names the open project, or a stored one when the welcome page's bin asked (ADR 0126)
  const deleting =
    dialog?.kind === "delete"
      ? (status.projects.find((p) => p.id === (dialog.id ?? current?.id)) ??
        null)
      : null;
  return (
    <>
      {!readOnly && dialog?.kind === "new" ? (
        <NewProjectDialog
          languageVersions={languageVersions}
          useTemplates={useTemplates}
          useZipImport={useZipImport}
          useGithubImport={useGithubImport}
          onImportGithub={importGithub}
          account={{ mode: accountMode, login: accountLogin }}
          onSignIn={(opener) => githubAccount().getState().openDialog(opener)}
          initialRoute={dialog.route}
          onRouteChange={setNewRoute}
          onCreateRepository={(choice, signal) =>
            createRemoteRepository(repoDeps, choice, signal)
          }
          onResolveOwner={(signal) => resolveOwner(repoDeps, signal)}
          onCreate={async (request, signal) => {
            const id = await create(request, signal);
            // null: the dialog closed during the read and nothing was stored (F-413). The signal can't tell, because modal.run
            // calls onClose once this resolves, and closing the dialog aborts it too. Throwing an AbortError keeps that stale run
            // from closing a dialog the user opened later.
            if (id === null)
              throw new DOMException("The dialog was closed.", "AbortError");
            if (request.github === undefined) return;
            // the GitHub page opens on the new project, starting on the direct option (ADR 0125)
            githubSync().getState().markCreated(id);
            pageStore.getState().open("github");
            landed = true;
          }}
          onRestore={restoreBackup}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && importReport !== null && dialog === null ? (
        <ImportReportDialog report={importReport} onClose={closeImportReport} />
      ) : null}
      {!readOnly && backupReport !== null && dialog === null ? (
        <BackupReportDialog report={backupReport} onClose={closeBackupReport} />
      ) : null}
      {!readOnly && dialog?.kind === "rename" && current ? (
        <ProjectNameDialog
          initialName={current.name}
          onSubmit={(name) => rename(current.id, name)}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && dialog?.kind === "export" && current ? (
        <ExportDialog
          projectName={current.name}
          imported={current.source !== undefined}
          list={async () => {
            const listed = await getEngine().listFiles();
            if ("ok" in listed) throw new Error(listed.message);
            return listed.files.map((f) => f.path);
          }}
          onExport={exportProject}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && dialog?.kind === "regenerate-metro" && current ? (
        <RegenerateDialog
          preview={previewMetro}
          onRegenerate={regenerateMetroMap}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && dialog?.kind === "export-all" ? (
        <ExportAllDialog
          stats={() => getEngine().backupStats()}
          imported={status.projects.some((p) => p.source !== undefined)}
          onExport={exportAll}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && dialog?.kind === "delete" && deleting ? (
        <DeleteProjectDialog
          project={deleting}
          onConfirm={() => remove(deleting.id)}
          onClose={closeDialog}
        />
      ) : null}
    </>
  );
}
