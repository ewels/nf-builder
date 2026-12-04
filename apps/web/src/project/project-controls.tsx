// The connected project switcher and whichever dialog is open (F-202, F-203). The dialog state is in the store, so the
// header's Templates button opens the New project dialog too.
import { installedPackVersions, METRO_MMD_PATH } from "@nf-builder/engine";
import { type JSX, useEffect, useRef } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { BackupReportDialog } from "../import/backup-summary";
import { ImportReportDialog } from "../import/import-report-dialog";
import { useGithubImport } from "../import/use-github-import";
import { AddMetroDialog } from "../metro/add-metro-dialog";
import { RegenerateDialog } from "../metro/regenerate-dialog";
import { useReadOnly } from "../read-only/read-only-store";
import { AddDocsDialog } from "./add-docs-dialog";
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

async function previewMetro() {
  const result = await getEngine().metroPreview();
  if ("ok" in result) throw new Error(result.message);
  return result;
}

export function ProjectControls(): JSX.Element {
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
  const open = useProjects((s) => s.open);
  const rename = useProjects((s) => s.rename);
  const remove = useProjects((s) => s.remove);
  const exportProject = useProjects((s) => s.exportProject);
  const exportAll = useProjects((s) => s.exportAll);
  const addDocsPublishing = useProjects((s) => s.addDocsPublishing);
  const addMetroMap = useProjects((s) => s.addMetroMap);
  const regenerateMetroMap = useProjects((s) => s.regenerateMetroMap);
  const hasMetroMap = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === METRO_MMD_PATH) ?? false,
  );
  const showDialog = useProjects((s) => s.showDialog);
  const newRoute = useProjects((s) => s.newRoute);
  const setNewRoute = useProjects((s) => s.setNewRoute);
  const closeDialog = useProjects((s) => s.closeDialog);
  // a dialog's own unmount can't restore focus, so put it back on the element that opened it once the dialog has gone
  // (WCAG 2.4.3). The store recorded that element when the dialog was requested, before the dialog took focus; if it has
  // left the page, the switcher's button gets focus.
  const button = useRef<HTMLButtonElement>(null);
  const shown = useRef(false);
  useEffect(() => {
    if (dialog === null && shown.current) {
      focusTarget(opener, button.current)?.focus();
    }
    shown.current = dialog !== null;
  }, [dialog, opener]);
  const { current } = status;
  return (
    <>
      <ProjectSwitcher
        projects={status.projects}
        current={current}
        buttonRef={button}
        readOnly={readOnly}
        disabled={status.storage !== "ready"}
        onOpen={(id) => void open(id).catch(() => undefined)} // the status carries `openError`
        onNew={() => showDialog({ kind: "new", route: newRoute })}
        onRename={() => showDialog({ kind: "rename" })}
        onDelete={() => showDialog({ kind: "delete" })}
        onExportAll={() => showDialog({ kind: "export-all" })}
        onAddDocs={() => showDialog({ kind: "add-docs" })}
        onAddMetro={() => showDialog({ kind: "add-metro" })}
        hasMetroMap={hasMetroMap}
      />
      {!readOnly && dialog?.kind === "new" ? (
        <NewProjectDialog
          languageVersions={languageVersions}
          useTemplates={useTemplates}
          useZipImport={useZipImport}
          useGithubImport={useGithubImport}
          onImportGithub={importGithub}
          projects={status.projects}
          currentId={current?.id ?? null}
          initialRoute={dialog.route}
          onRouteChange={setNewRoute}
          onCreate={create}
          onRestore={restoreBackup}
          onOpen={open}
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
      {!readOnly && dialog?.kind === "add-docs" && current ? (
        <AddDocsDialog
          preview={async () => {
            const result = await getEngine().docsPublishingPreview();
            if ("ok" in result) throw new Error(result.message);
            return result;
          }}
          onAdd={addDocsPublishing}
          onClose={closeDialog}
        />
      ) : null}
      {!readOnly && dialog?.kind === "add-metro" && current ? (
        <AddMetroDialog
          preview={previewMetro}
          onAdd={addMetroMap}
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
      {!readOnly && dialog?.kind === "delete" && current ? (
        <DeleteProjectDialog
          project={current}
          onConfirm={() => remove(current.id)}
          onClose={closeDialog}
        />
      ) : null}
    </>
  );
}
