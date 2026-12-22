import { type JSX, type ReactNode, useState } from "react";
import { ActionIcon } from "../ui/action-icons";
import { Select } from "../ui/select";
import { GlyphIcon } from "./icons";
import { NextflowMark } from "./nextflow-mark";
import { ThemeControl } from "./theme-control";

const APP_NAME = "nf-builder";
// Absolute: only GitHub Pages serves the docs beside the app; the Studio image and Netlify builds don't have them.
const DOCS_URL = "https://ewels.github.io/nf-builder";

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
  /** Opens the Export dialog (F-404, UX-62). */
  readonly onExport: () => void;
  /** Read-only: downloads the zip with the layout at once, with no dialog (F-717, UX-04, ADR 0103). */
  readonly onExportNow: () => void;
  /** A project is open (F-404). */
  readonly canExport: boolean;
  /** Below 1024 px (F-703, UX-04): the mark, the switcher, a Read-only badge, Export .zip and the theme; no New project…, save state, Docs or version selector. */
  readonly readOnly?: boolean;
  /** The GitHub account control (F-402, UX-63): after the last divider; not shown when read-only. */
  readonly github?: ReactNode;
  /** The repository page at the linked branch when the open project is linked to GitHub (UX-63, ADR 0123): View on GitHub takes the place of Export .zip, and the Sync control is the primary button only when there are changes to push (ADR 0124). Export is in the project switcher then. */
  readonly githubUrl?: string | null;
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

/** The save state: shown in the editable header, only to assistive technology and tests in the read-only one, which writes nothing (the ReadOnly artboard has none, F-717). */
function SaveState({
  label,
  saved,
  failed,
  hidden = false,
}: {
  readonly label: string;
  readonly saved: boolean;
  readonly failed: string | null;
  readonly hidden?: boolean;
}): JSX.Element {
  return (
    <p
      className={[
        "save-state",
        failed === null ? "" : "is-failed",
        hidden ? "visually-hidden" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="status"
      title={failed ?? undefined}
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
      {label}
      {failed ? <span className="visually-hidden">: {failed}</span> : null}
    </p>
  );
}

const Divider = (): JSX.Element => (
  <span className="header-divider" aria-hidden="true" />
);

const DocsLink = (): JSX.Element => (
  <a
    className="btn btn-ghost"
    href={DOCS_URL}
    target="_blank"
    rel="noopener noreferrer"
  >
    Docs
    <span className="visually-hidden"> (opens in a new tab)</span>
  </a>
);

/** The header with no project open (F-714, UX-01): the brand, "No project open", New project…, Docs and the theme control only; there is no Import button, importing is in the New project dialog and the welcome page (UX-01, ADR 0123). */
export function WelcomeHeader({
  onNewProject,
  readOnly = false,
  github,
}: {
  readonly onNewProject: () => void;
  readonly readOnly?: boolean;
  /** The GitHub account control (F-402, UX-63), before the theme control; not shown when read-only. */
  readonly github?: ReactNode;
}): JSX.Element {
  return (
    <header className="app-header">
      <div className="brand">
        <NextflowMark />
        <h1 className="app-name">{APP_NAME}</h1>
      </div>
      <span className="hint header-status">No project open</span>
      {readOnly ? (
        <span className="badge badge-neutral read-only-badge">
          <ActionIcon name="lock" />
          Read-only
        </span>
      ) : (
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onNewProject}
          >
            New project…
          </button>
        </div>
      )}
      {readOnly ? null : github}
      {readOnly ? null : <DocsLink />}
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
  onExport,
  onExportNow,
  canExport,
  readOnly = false,
  github,
  githubUrl = null,
}: AppHeaderProps): JSX.Element {
  if (readOnly)
    return (
      <header className="app-header">
        <div className="brand">
          <NextflowMark />
          <h1 className="app-name visually-hidden">{APP_NAME}</h1>
        </div>
        {projectControls}
        <span className="badge badge-neutral read-only-badge">
          <ActionIcon name="lock" />
          Read-only
        </span>
        <SaveState label={saveLabel} saved={saved} failed={saveFailed} hidden />
        <button
          type="button"
          className="btn btn-secondary btn-sm header-export"
          disabled={!canExport}
          onClick={onExportNow}
        >
          <ActionIcon name="download" />
          Export .zip
        </button>
        <ThemeControl />
      </header>
    );
  return (
    <header className="app-header">
      <div className="brand">
        <NextflowMark />
        <h1 className="app-name">{APP_NAME}</h1>
      </div>
      <Divider />
      {projectControls}
      <SaveState label={saveLabel} saved={saved} failed={saveFailed} />
      {history}
      <div className="header-actions">
        <button type="button" className="btn btn-ghost" onClick={onNewProject}>
          New project…
        </button>
        {githubUrl === null ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canExport}
            onClick={onExport}
          >
            <ActionIcon name="download" />
            Export .zip
          </button>
        ) : (
          <a
            className="btn btn-ghost"
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <GlyphIcon name="external" size={16} />
            View on GitHub
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        )}
      </div>
      <Divider />
      {github}
      <VersionPicker languageVersions={languageVersions} />
      <DocsLink />
      <ThemeControl />
    </header>
  );
}
