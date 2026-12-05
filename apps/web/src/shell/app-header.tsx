import { type JSX, type ReactNode, useState } from "react";
import {
  isFramed,
  PersistenceNote,
  StorageWarning,
} from "../project/project-status";
import type { StorageUsage } from "../project/storage-health";
import { Select } from "../ui/select";
import { NextflowMark } from "./nextflow-mark";
import { ThemeControl } from "./theme-control";

const APP_NAME = "nf-builder";

interface AppHeaderProps {
  readonly languageVersions: readonly string[];
  readonly projectControls: ReactNode;
  readonly saveLabel: string;
  readonly saveFailed: string | null;
  readonly storageWarning: StorageUsage | null;
  /** True when the browser refused persistent storage. */
  readonly storageNote: boolean;
  /** Opens the New project dialog on its last route (UX-01, UX-60). */
  readonly onNewProject: () => void;
  /** Opens the New project dialog on its Import route: the one Import (UX-01, ADR 0071). */
  readonly onImport: () => void;
  /** Opens the Export dialog (F-404, UX-62). */
  readonly onExport: () => void;
  /** A project is open (F-404). */
  readonly canExport: boolean;
  /** Below 1024 px (F-703, UX-04): no New project…, Import, Export or version selector. */
  readonly readOnly?: boolean;
}

function VersionPicker({
  languageVersions,
}: {
  readonly languageVersions: readonly string[];
}): JSX.Element {
  const [version, setVersion] = useState(languageVersions[0] ?? "");
  return (
    <div className="version-picker">
      <span className="version-label">Nextflow</span>
      <Select
        aria-label="Nextflow version"
        size="sm"
        value={version}
        options={languageVersions.map((v) => ({ value: v, label: v }))}
        onChange={setVersion}
      />
    </div>
  );
}

export function AppHeader({
  languageVersions,
  projectControls,
  saveLabel,
  saveFailed,
  storageWarning,
  storageNote,
  onNewProject,
  onImport,
  onExport,
  canExport,
  readOnly = false,
}: AppHeaderProps): JSX.Element {
  return (
    <header className="app-header">
      <div className="brand">
        <NextflowMark />
        <h1 className="app-name">{APP_NAME}</h1>
      </div>
      {readOnly ? (
        <span className="badge badge-info read-only-badge">Read-only</span>
      ) : null}
      {projectControls}
      <p
        className={saveFailed === null ? "save-state" : "save-state is-failed"}
        role="status"
        title={saveFailed ?? undefined}
      >
        {saveLabel}
        {saveFailed ? (
          <span className="visually-hidden">: {saveFailed}</span>
        ) : null}
      </p>
      {storageWarning ? <StorageWarning usage={storageWarning} /> : null}
      {storageNote ? <PersistenceNote framed={isFramed()} /> : null}
      {readOnly ? null : (
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onNewProject}
          >
            New project…
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onImport}
          >
            Import
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canExport}
            onClick={onExport}
          >
            Export
          </button>
          <VersionPicker languageVersions={languageVersions} />
        </div>
      )}
      <ThemeControl />
    </header>
  );
}
