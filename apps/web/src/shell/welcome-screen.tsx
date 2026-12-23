// The page while no project is open and none is opening (F-319, F-714, UX-60): what nf-builder is, the three ways to
// start, and the projects already stored in this browser, on the Welcome artboard. Presentational; `WelcomePage` connects it.
import { type JSX, useEffect, useRef } from "react";
import type { NewProjectRoute } from "../project/new-project-dialog";
import { projectLine } from "../project/opened";
import { ActionIcon } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import type { ProjectMeta, WorkspaceStatus } from "../workspace/types";
import { GlyphIcon, type GlyphName } from "./icons";
import { NextflowMark } from "./nextflow-mark";
import "./welcome.css";

/**
 * Whether the welcome screen takes the centre. Not before `start` has loaded the stored projects (the list would flash empty), and not while a project is open, opening, or failed to open. Not read-only
 * either unless projects are stored: New project, Import and the dialogs are unavailable below 1024 px (F-703, UX-04), so
 * read-only shows the list with Open only (ADR 0112).
 */
export function showWelcome(input: {
  readonly readOnly: boolean;
  readonly hasProject: boolean;
  readonly started: boolean;
  readonly status: WorkspaceStatus;
}): boolean {
  const { status } = input;
  return (
    // read-only has no start cards, so with nothing stored there is nothing to show but the placeholder (ADR 0112)
    (!input.readOnly || status.projects.length > 0) &&
    input.started &&
    !input.hasProject &&
    status.storage === "ready" &&
    status.current === null &&
    status.opening === null &&
    status.openError === null
  );
}

interface WelcomeScreenProps {
  readonly projects: readonly ProjectMeta[];
  /** The number of files in each stored project; null until loaded (the rows then read without a count). */
  readonly fileCounts: Readonly<Record<string, number>> | null;
  /** Counted changes of each GitHub-linked project; null (or a missing entry) shows no count (F-410, UX-63). */
  readonly changeCounts?: Readonly<Record<string, number | null>> | null;
  readonly now: Date;
  /** Opens the New project dialog on this route: the same dialog and route chooser as the header's (UX-01). */
  readonly onNew: (route: NewProjectRoute) => void;
  readonly onOpen: (id: string) => void;
  /** Asks to delete a stored project: opens the Delete project dialog (UX-60, ADR 0126); no bin button without it or in read-only. */
  readonly onDelete?: (id: string) => void;
  /** Opens Export all projects (IO-04). */
  readonly onBackUpAll: () => void;
  /** Opens New project on its Restore backup route (IO-04). */
  readonly onRestore: () => void;
  /** Moves focus to the heading once, on arrival by Close project or by closing the last tab (UX-20). */
  readonly focusHeading?: boolean;
  /** Below 1024 px: the project list with Open only, without the start cards, Back up all projects and Restore backup (UX-04). */
  readonly readOnly?: boolean;
}

const STARTS: readonly {
  label: string;
  hint: string;
  route: NewProjectRoute;
  icon: GlyphName;
}[] = [
  {
    label: "New project",
    hint: "Start blank with an entry workflow",
    route: "blank",
    icon: "plus",
  },
  {
    label: "From template",
    hint: "Hello world, Samplesheet to MultiQC",
    route: "template",
    icon: "template",
  },
  {
    label: "Import",
    hint: "From GitHub, a zip or a backup",
    route: "import",
    icon: "upload",
  },
];

function StartCard({
  label,
  hint,
  route,
  icon,
  onNew,
}: (typeof STARTS)[number] & {
  readonly onNew: (route: NewProjectRoute) => void;
}): JSX.Element {
  const hintId = `welcome-card-${route}-hint`;
  // the card is a div and its title the button, stretched over the card: a button whose name is its title only keeps
  // the visible text inside the accessible name (WCAG 2.5.3), and the hint describes it
  return (
    <div className="card card-pick welcome-card">
      <span className="welcome-card-icon">
        <GlyphIcon name={icon} size={20} />
      </span>
      <button
        type="button"
        className="welcome-card-title"
        aria-describedby={hintId}
        onClick={() => onNew(route)}
      >
        {label}
      </button>
      <span id={hintId} className="hint">
        {hint}
      </span>
    </div>
  );
}

export function WelcomeScreen({
  projects,
  fileCounts,
  changeCounts = null,
  now,
  onNew,
  onOpen,
  onDelete,
  onBackUpAll,
  onRestore,
  focusHeading = false,
  readOnly = false,
}: WelcomeScreenProps): JSX.Element {
  const recent = [...projects].sort((a, b) => b.openedAt - a.openedAt);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);
  return (
    <main
      className={recent.length === 0 ? "welcome is-alone" : "welcome"}
      aria-labelledby="welcome-title"
    >
      <section className="welcome-hero">
        <NextflowMark size={44} />
        <div>
          <h2 id="welcome-title" tabIndex={-1} ref={heading}>
            Welcome to nf-builder
          </h2>
          <p className="welcome-lead">
            Build Nextflow pipelines visually in your browser. Projects are
            stored in this browser only.
          </p>
        </div>
        {readOnly ? null : (
          <div className="welcome-cards">
            {STARTS.map((start) => (
              <StartCard key={start.route} {...start} onNew={onNew} />
            ))}
          </div>
        )}
        <p className="hint">
          Your projects never leave this browser unless you export them.
          Clearing site data deletes them.
        </p>
      </section>
      {recent.length === 0 ? null : (
        <section
          className="card welcome-projects"
          aria-labelledby="welcome-projects-title"
        >
          <div className="welcome-projects-head">
            <h2 id="welcome-projects-title">Projects in this browser</h2>
            <span className="hint">{recent.length}</span>
          </div>
          <ul>
            {recent.map((project) => (
              <li key={project.id}>
                <div className="welcome-project-text">
                  <div className="welcome-project-name">{project.name}</div>
                  <div className="hint">
                    {projectLine(
                      project,
                      fileCounts?.[project.id] ??
                        (fileCounts === null ? undefined : 0),
                      now,
                      changeCounts?.[project.id],
                    )}
                  </div>
                </div>
                {readOnly || onDelete === undefined ? null : (
                  <IconButton
                    size="sm"
                    label={`Delete ${project.name}`}
                    tooltip="Delete project"
                    tooltipDelay={0}
                    icon={<ActionIcon name="trash" />}
                    onClick={() => onDelete(project.id)}
                  />
                )}
                <button
                  className="btn btn-secondary btn-sm welcome-project-open"
                  type="button"
                  aria-label={`Open ${project.name}`}
                  onClick={() => onOpen(project.id)}
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
          {readOnly ? null : (
            <div className="welcome-projects-foot">
              <button
                type="button"
                className="btn btn-link"
                onClick={onBackUpAll}
              >
                Back up all projects
              </button>
              <button
                type="button"
                className="btn btn-link"
                onClick={onRestore}
              >
                Restore backup
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
