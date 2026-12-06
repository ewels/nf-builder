// The backup in the Import route and its report (F-406, IO-04, UX-60): what a staged backup would restore, and what a
// restore did. Presentational (AR-31); the numbers come from the worker.
import { formatBytes } from "@nf-builder/sources";
import { type JSX, useEffect, useId, useRef } from "react";
import { showModalOnce } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import type { BackupSummary, RestoredBackup } from "../workspace/types";
import { plural, SkippedList } from "./import-summary";

const unlistedText = (n: number): string =>
  `${plural(n, "file", "files")} ${n === 1 ? "isn't" : "aren't"} in the backup's manifest and will not be restored.`;

export function BackupSummaryView(props: {
  readonly backup: BackupSummary;
}): JSX.Element {
  const { backup } = props;
  return (
    <section className="import-summary">
      <h3>Backup</h3>
      <ul className="import-paths">
        {backup.projects.map((project, index) => (
          // two projects can share a name
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is static between renders
          <li key={`${index}:${project.name}`}>
            <strong>{project.name}</strong>
            {`: Nextflow ${project.languageVersion}, ${plural(project.files, "file", "files")}, ${formatBytes(project.bytes)}`}
            {project.problem === null ? null : (
              <span className="dialog-error">
                {" "}
                {project.name} {project.problem}, so it will not be restored.
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="muted">
        Projects are added to the ones already in this browser, with new ids.
      </p>
      <SkippedList groups={backup.skipped} />
      {backup.unlisted > 0 ? (
        <p className="muted">{unlistedText(backup.unlisted)}</p>
      ) : null}
      {backup.droppedSources > 0 ? (
        <p className="muted">
          A project's source wasn't recognised and was left out.
        </p>
      ) : null}
    </section>
  );
}

export function BackupReportDialog(props: {
  readonly report: RestoredBackup;
  onClose(): void;
}): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => showModalOnce(ref.current), []);
  const { report } = props;
  return (
    <dialog
      ref={ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={props.onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Backup restored"
        onClose={() => ref.current?.close()}
      />
      <div className="dialog-body">
        <p>
          {`Restored ${plural(report.projects.length, "project", "projects")}, added to the projects already in this browser.`}
        </p>
        <ul className="import-paths">
          {report.projects.map((project) => (
            <li key={project.id}>{project.name}</li>
          ))}
        </ul>
        {report.skipped.length > 0 ? (
          <>
            <h3>Not restored</h3>
            <ul className="import-paths">
              {report.skipped.map((project, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the list is static between renders
                <li key={`${index}:${project.name}`}>
                  {project.name} {project.reason}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <SkippedList groups={report.files} />
        {report.unlisted.length > 0 ? (
          <>
            <h3>Not in the manifest</h3>
            <p className="muted">{unlistedText(report.unlisted.length)}</p>
            <ul className="import-paths">
              {report.unlisted.slice(0, 100).map((path) => (
                <li key={path}>{path}</li>
              ))}
            </ul>
          </>
        ) : null}
        {report.droppedSources.length > 0 ? (
          <>
            <h3>Sources not recognised</h3>
            <ul className="import-paths">
              {report.droppedSources.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <DialogFooter>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => ref.current?.close()}
        >
          Done
        </button>
      </DialogFooter>
    </dialog>
  );
}
