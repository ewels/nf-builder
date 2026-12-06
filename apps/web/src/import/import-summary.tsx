// The summary of what an import would bring in, shared by the zip and GitHub sources (F-403, F-401; IO-12, UX-61). Presentational
// (AR-31): the numbers come from `planImport` or the worker's stage, and the ignore list is an editable text box.
import {
  formatBytes,
  formatCount,
  type ImportSummary,
  type LimitBreach,
  type SkipReason,
} from "@nf-builder/sources";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";

/** Plain words for why files are left out (F-319, UX-61). */
export const SKIP_LABELS: Record<SkipReason, string> = {
  ignored: "Matched the ignore list",
  "too-large": "Larger than the size limits, too big to keep",
  "binary-too-large": "Binary files over 10 MB",
  binary: "Binary files aren't added to an open project yet",
  "unsafe-path": "Paths that aren't safe to write",
  duplicate: "Same path twice",
  unsupported: "Compressed in a way the browser can't read",
};

/** One sentence of help under each reason. */
export const SKIP_HELP: Record<SkipReason, string> = {
  ignored: "Remove the matching line from the ignore list to import them.",
  "too-large": "Text files over 1 MB and other files over 10 MB are left out.",
  "binary-too-large":
    "Binary files up to 10 MB are kept; larger ones are left out.",
  binary: "Create a new project from the zip to keep binary files.",
  "unsafe-path":
    "These paths would write outside the project, so they are left out.",
  duplicate: "The archive lists the same path more than once.",
  unsupported:
    "These entries use a compression method that can't be read here.",
};

export const plural = (n: number, one: string, many: string): string =>
  n === 1 ? `1 ${one}` : `${formatCount(n)} ${many}`;

const breachText = (b: LimitBreach): string =>
  b.limit === "files"
    ? `${formatCount(b.actual)} files is over the limit of ${formatCount(b.max)}. Add patterns to the ignore list, such as docs/ or tests/.`
    : `${formatBytes(b.actual)} is over the limit of ${formatBytes(b.max)}. Add patterns to the ignore list, such as data/.`;

/** The skipped files, grouped by reason; every group is open (F-712, UX-61). Paths are mono and comma separated. */
export function SkippedGroups(props: {
  readonly groups: ImportSummary["skipped"];
}): JSX.Element | null {
  if (props.groups.length === 0) return null;
  return (
    <div className="import-skipped">
      {props.groups.map((group) => (
        <div key={group.reason} className="import-skipped-group">
          <div className="import-skipped-label">
            {SKIP_LABELS[group.reason]}: {plural(group.count, "file", "files")},{" "}
            {formatBytes(group.bytes)}
          </div>
          <p className="hint">{SKIP_HELP[group.reason]}</p>
          <p className="mono import-skipped-paths">
            {group.paths.join(", ")}
            {group.count > group.paths.length
              ? `${group.paths.length > 0 ? " " : ""}and ${formatCount(group.count - group.paths.length)} more`
              : null}
          </p>
        </div>
      ))}
    </div>
  );
}

/** The skipped files, grouped by reason, as a closed `<details>`. */
export function SkippedList(props: {
  readonly groups: ImportSummary["skipped"];
}): JSX.Element | null {
  const total = props.groups.reduce((n, g) => n + g.count, 0);
  if (total === 0) return null;
  return (
    <details>
      <summary>Skipped files ({formatCount(total)})</summary>
      {props.groups.map((group) => (
        <div key={group.reason}>
          <h4>
            {SKIP_LABELS[group.reason]}: {plural(group.count, "file", "files")},{" "}
            {formatBytes(group.bytes)}
          </h4>
          <p className="muted">{SKIP_HELP[group.reason]}</p>
          <ul className="import-paths">
            {group.paths.map((path, index) => (
              // the same path can be listed twice (duplicate entries)
              // biome-ignore lint/suspicious/noArrayIndexKey: the list is static between renders
              <li key={`${index}:${path}`}>{path}</li>
            ))}
            {group.count > group.paths.length ? (
              <li className="muted">
                and {formatCount(group.count - group.paths.length)} more
              </li>
            ) : null}
          </ul>
        </div>
      ))}
    </details>
  );
}

export function ImportSummaryView(props: {
  readonly summary: ImportSummary;
  /** The text in the box, which may be ahead of the summary. */
  readonly ignore: string;
  onIgnoreChange(text: string): void;
  /** The GitHub source's limits; the zip's are refused when it is read. */
  readonly breaches?: readonly LimitBreach[];
  /** False shows the "No Nextflow scripts" warning (IO-14). Not passed for a zip. */
  readonly hasNextflow?: boolean;
}): JSX.Element {
  const ids = useId();
  const { summary } = props;
  const problemsId = `${ids}-problems`;
  const skipped = summary.skipped.reduce((n, g) => n + g.count, 0);
  return (
    <section className="import-summary" aria-label="What would be imported">
      <div className="import-badges">
        <span className="badge badge-success">
          {plural(summary.files, "file", "files")}
        </span>
        {skipped > 0 ? (
          <span className="badge badge-warning">
            {formatCount(skipped)} skipped
          </span>
        ) : null}
        <span className="muted">{formatBytes(summary.bytes)}</span>
      </div>
      {summary.stripped !== null ? (
        <p className="muted">
          Removed the top-level folder {summary.stripped}/.
        </p>
      ) : null}
      {props.hasNextflow === false ? (
        <p className="muted">No Nextflow scripts (.nf) found.</p>
      ) : null}
      {props.breaches?.map((b) => (
        <p className="dialog-error" key={b.limit}>
          {breachText(b)}
        </p>
      ))}
      <SkippedGroups groups={summary.skipped} />
      <FormRow
        stacked
        label="Ignore list"
        help="One pattern per line, as in .gitignore. A trailing / matches a folder and a leading / anchors to the top. Text files over 1 MB and binary files over 10 MB are always skipped."
      >
        {(c) => (
          <textarea
            id={c.id}
            className="import-ignore"
            rows={6}
            spellCheck={false}
            value={props.ignore}
            aria-describedby={
              summary.ignoreProblems.length > 0
                ? `${problemsId} ${c.describedBy ?? ""}`.trim()
                : c.describedBy
            }
            aria-invalid={summary.ignoreProblems.length > 0}
            onChange={(event) => props.onIgnoreChange(event.target.value)}
          />
        )}
      </FormRow>
      {summary.ignoreProblems.length > 0 ? (
        <ul className="dialog-error" id={problemsId}>
          {summary.ignoreProblems.map((problem) => (
            <li key={problem.line}>
              Line {problem.line}: {problem.message}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
