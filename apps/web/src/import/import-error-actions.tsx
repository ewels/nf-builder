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
  const github = repoUrl(repo);
  const shown = actions.filter((action) => {
    if (action === "retry") return onRetry !== undefined;
    if (action === "change-ref") return onChangeRef !== undefined;
    if (action === "add-ignore") return onAddIgnore !== undefined;
    if (action === "open-on-github") return github !== null;
    return true;
  });
  if (shown.length === 0) return null;
  return (
    <div className="import-error-actions">
      {shown.map((action) => {
        switch (action) {
          case "retry":
            return (
              <button key={action} type="button" onClick={onRetry}>
                Try again
              </button>
            );
          case "change-ref":
            return (
              <button key={action} type="button" onClick={onChangeRef}>
                Change branch or tag
              </button>
            );
          case "add-ignore":
            return (
              <button key={action} type="button" onClick={onAddIgnore}>
                Add ignore patterns
              </button>
            );
          case "open-on-github":
            return (
              <a
                key={action}
                href={github ?? ""}
                target="_blank"
                rel="noreferrer"
              >
                Open on GitHub
              </a>
            );
          default:
            return (
              <a
                key={action}
                href={REPORT_URL}
                target="_blank"
                rel="noreferrer"
              >
                Report a problem
              </a>
            );
        }
      })}
    </div>
  );
}
