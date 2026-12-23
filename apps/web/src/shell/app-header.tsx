import type { JSX, ReactNode } from "react";
import { ActionIcon } from "../ui/action-icons";
import { GlyphIcon } from "./icons";
import { NextflowMark } from "./nextflow-mark";
import { showWorkflow } from "./page-store";
import { ThemeControl } from "./theme-control";

const APP_NAME = "nf-builder";
// Absolute: only GitHub Pages serves the docs beside the app; the Studio image and Netlify builds don't have them.
const DOCS_URL = "https://ewels.github.io/nf-builder";

interface AppHeaderProps {
  readonly projectControls: ReactNode;
  readonly saveLabel: string;
  /** Whether the project is saved: the label gets a tick. */
  readonly saved: boolean;
  readonly saveFailed: string | null;
  /** Undo and Redo, beside the save state (F-209, ADR 0103); null where there are none. */
  readonly history: ReactNode;
  /** Read-only: downloads the zip with the layout at once, with no dialog (F-717, UX-04, ADR 0103). */
  readonly onExportNow: () => void;
  /** A project is open (F-404). */
  readonly canExport: boolean;
  /** Below 1024 px (F-703, UX-04): the mark, the switcher, a Read-only badge, Export .zip and the theme; no save state or Docs. */
  readonly readOnly?: boolean;
}

/** The save state: shown in the editable header, only to assistive technology and tests in the read-only one, which writes nothing (the ReadOnly artboard has none, F-717). */
function SaveState({
  label,
  saved,
  failed,
  hidden = false,
  steady = false,
}: {
  readonly label: string;
  readonly saved: boolean;
  readonly failed: string | null;
  readonly hidden?: boolean;
  /** Keeps one width as the label changes. */
  readonly steady?: boolean;
}): JSX.Element {
  return (
    <p
      className={[
        "save-state",
        failed === null ? "" : "is-failed",
        hidden ? "visually-hidden" : "",
        steady ? "is-steady" : "",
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

const DocsLink = ({ icon = false }: { readonly icon?: boolean }) => (
  <a
    className="btn btn-ghost"
    href={DOCS_URL}
    target="_blank"
    rel="noopener noreferrer"
  >
    {icon ? <GlyphIcon name="external" size={16} /> : null}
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
  projectControls,
  saveLabel,
  saved,
  saveFailed,
  history,
  onExportNow,
  canExport,
  readOnly = false,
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
        <h1 className="brand-heading">
          <button
            type="button"
            className="btn btn-ghost brand-home"
            onClick={showWorkflow}
          >
            <NextflowMark />
            <span className="app-name">{APP_NAME}</span>
          </button>
        </h1>
      </div>
      <Divider />
      {projectControls}
      <SaveState
        label={saveLabel}
        saved={saved}
        failed={saveFailed}
        steady={canExport}
      />
      {history}
      <div className="header-actions">
        <DocsLink icon />
        <ThemeControl />
      </div>
    </header>
  );
}
