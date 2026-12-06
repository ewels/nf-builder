import { type JSX, type ReactNode, useState } from "react";
import { ActionIcon } from "../ui/action-icons";
import { Select } from "../ui/select";
import { NextflowMark } from "./nextflow-mark";
import { ThemeControl } from "./theme-control";

const APP_NAME = "nf-builder";

interface AppHeaderProps {
  readonly languageVersions: readonly string[];
  readonly projectControls: ReactNode;
  readonly saveLabel: string;
  /** Whether the project is saved: the label gets a tick. */
  readonly saved: boolean;
  readonly saveFailed: string | null;
  /** Undo and Redo, beside the save state (F-209, ADR 0103); null where there are none. */
  readonly history: ReactNode;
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

const Divider = (): JSX.Element => (
  <span className="header-divider" aria-hidden="true" />
);

/** The header with no project open (F-714, UX-01): the brand, "No project open", New project…, Import and the theme control only. */
export function WelcomeHeader({
  onNewProject,
  onImport,
}: {
  readonly onNewProject: () => void;
  readonly onImport: () => void;
}): JSX.Element {
  return (
    <header className="app-header">
      <div className="brand">
        <NextflowMark />
        <h1 className="app-name">{APP_NAME}</h1>
      </div>
      <span className="hint header-status">No project open</span>
      <div className="header-actions">
        <button type="button" className="btn btn-ghost" onClick={onNewProject}>
          New project…
        </button>
        <button type="button" className="btn btn-ghost" onClick={onImport}>
          Import
        </button>
      </div>
      <ThemeControl />
    </header>
  );
}

export function AppHeader({
  languageVersions,
  projectControls,
  saveLabel,
  saved,
  saveFailed,
  history,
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
      ) : (
        <Divider />
      )}
      {projectControls}
      <p
        className={saveFailed === null ? "save-state" : "save-state is-failed"}
        role="status"
        title={saveFailed ?? undefined}
      >
        {saved ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M3 8.5l3 3 7-7" />
          </svg>
        ) : null}
        {saveLabel}
        {saveFailed ? (
          <span className="visually-hidden">: {saveFailed}</span>
        ) : null}
      </p>
      {history}
      {readOnly ? null : (
        <>
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onNewProject}
            >
              New project…
            </button>
            <button type="button" className="btn btn-ghost" onClick={onImport}>
              Import
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canExport}
              onClick={onExport}
            >
              <ActionIcon name="download" />
              Export .zip
            </button>
          </div>
          <Divider />
          <VersionPicker languageVersions={languageVersions} />
        </>
      )}
      <ThemeControl />
    </header>
  );
}
