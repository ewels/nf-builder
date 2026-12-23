// The GitHub page of a project without a repository (F-722, UX-63): what to do instead, until F-725 creates one from here.
import type { JSX } from "react";
import { useProjects } from "../project/project-store";
import { useGithubAccount } from "./account-store";

export default function NotLinked(): JSX.Element {
  const canExport = useProjects(
    (s) => s.status.current !== null && s.status.opening === null,
  );
  const showDialog = useProjects((s) => s.showDialog);
  const openDialog = useGithubAccount((s) => s.openDialog);
  return (
    <div className="page-missing">
      <h3>This project isn't on GitHub yet</h3>
      <p>
        This project isn't linked to a GitHub repository. Export it and commit
        the files with Git, or tick Create a GitHub repository when you start a
        new project.
      </p>
      <div className="page-missing-action">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={!canExport}
          onClick={() => showDialog({ kind: "export" })}
        >
          Export project…
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-lg"
          onClick={(event) => openDialog(event.currentTarget)}
        >
          GitHub account…
        </button>
      </div>
    </div>
  );
}
