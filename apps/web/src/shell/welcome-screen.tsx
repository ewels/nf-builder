// The centre of the page while no project is open and none is opening (F-319, UX-60): what NF Builder is, the three ways
// to start, and the projects already stored in this browser. Nothing else.
import type { JSX } from "react";
import type { NewProjectRoute } from "../project/new-project-dialog";
import type { ProjectMeta } from "../workspace/types";

interface WelcomeScreenProps {
  readonly projects: readonly ProjectMeta[];
  /** Opens the New project dialog on this route: the same dialog and route chooser as the header's (UX-01). */
  readonly onNew: (route: NewProjectRoute) => void;
  readonly onOpen: (id: string) => void;
}

const STARTS: readonly { label: string; route: NewProjectRoute }[] = [
  { label: "New project", route: "blank" },
  { label: "From template", route: "template" },
  { label: "Import", route: "import" },
];

export function WelcomeScreen({
  projects,
  onNew,
  onOpen,
}: WelcomeScreenProps): JSX.Element {
  const recent = [...projects].sort((a, b) => b.openedAt - a.openedAt);
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome to NF Builder</h2>
      <p>
        Build Nextflow pipelines visually in your browser. Projects are stored
        in this browser only.
      </p>
      <div className="welcome-actions">
        {STARTS.map(({ label, route }) => (
          <button
            key={route}
            type="button"
            className={route === "blank" ? "primary" : undefined}
            onClick={() => onNew(route)}
          >
            {label}
          </button>
        ))}
      </div>
      {recent.length === 0 ? null : (
        <div className="welcome-projects">
          <h3>Projects in this browser</h3>
          <ul>
            {recent.map((project) => (
              <li key={project.id}>
                <span className="welcome-project-name">{project.name}</span>
                <button
                  type="button"
                  aria-label={`Open ${project.name}`}
                  onClick={() => onOpen(project.id)}
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
