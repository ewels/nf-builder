// The actions beside a failed import's message (F-319, UX-61): buttons for what the page can do, links for what happens on
// GitHub. An action with nothing to act on here is left out.
import type { JSX } from "react";
import { type ImportErrorAction, REPORT_URL, repoUrl } from "./messages";

interface ImportErrorActionsProps {
  readonly actions: readonly ImportErrorAction[];
  /** The repository, as owner/name when it parsed. */
  readonly repo: string;
  readonly onRetry?: () => void;
  readonly onChangeRef?: () => void;
  readonly onAddIgnore?: () => void;
}

export function ImportErrorActions({
  actions,
  repo,
  onRetry,
  onChangeRef,
  onAddIgnore,
}: ImportErrorActionsProps): JSX.Element | null {
  // one row per action: its label and what it does, a handler (a button) or a link; absent when there is nothing to act on
  const table: Record<
    ImportErrorAction,
    { label: string; run?: () => void; href?: string | null }
  > = {
    retry: { label: "Try again", run: onRetry },
    "change-ref": { label: "Change branch or tag", run: onChangeRef },
    "add-ignore": { label: "Add ignore patterns", run: onAddIgnore },
    "open-on-github": { label: "Open on GitHub", href: repoUrl(repo) },
    report: { label: "Report a problem", href: REPORT_URL },
  };
  const shown = actions.flatMap((action) => {
    const row = table[action];
    return row.run === undefined && (row.href ?? null) === null
      ? []
      : [{ action, ...row }];
  });
  if (shown.length === 0) return null;
  return (
    <div className="import-error-actions">
      {shown.map(({ action, label, run, href }) =>
        run === undefined ? (
          <a key={action} href={href ?? ""} target="_blank" rel="noreferrer">
            {label}
          </a>
        ) : (
          <button
            className="btn btn-secondary"
            key={action}
            type="button"
            onClick={run}
          >
            {label}
          </button>
        ),
      )}
    </div>
  );
}
