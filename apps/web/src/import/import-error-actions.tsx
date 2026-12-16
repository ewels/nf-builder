// What a failed GitHub import shows (F-319, F-714, UX-61): a danger note with its title and message, then buttons for what
// the page can do and links for what happens on GitHub. An action with nothing to act on here is left out.
import type { JSX } from "react";
import { GlyphIcon } from "../shell/icons";
import {
  type ImportErrorAction,
  type ImportErrorView,
  REPORT_URL,
  repoUrl,
} from "./messages";

interface ImportErrorNoteProps {
  readonly view: ImportErrorView;
  /** The repository, as owner/name when it parsed; "" when there is no page to open. */
  readonly repo: string;
  readonly onRetry?: () => void;
  readonly onChangeRepo?: () => void;
  readonly onChangeRef?: () => void;
  readonly onAddIgnore?: () => void;
  /** Gets the Sign in button, which takes focus back when the account dialog closes. */
  readonly onSignIn?: (opener: HTMLElement) => void;
}

export function ImportErrorNote({
  view,
  repo,
  onRetry,
  onChangeRepo,
  onChangeRef,
  onAddIgnore,
  onSignIn,
}: ImportErrorNoteProps): JSX.Element {
  // one row per action: its label and what it does, a handler (a button) or a link; absent when there is nothing to act on
  const table: Record<
    ImportErrorAction,
    {
      label: string;
      run?: (opener: HTMLElement) => void;
      href?: string | null;
    }
  > = {
    retry: { label: "Try again", run: onRetry },
    "change-repo": { label: "Change repository", run: onChangeRepo },
    "sign-in": { label: "Sign in to GitHub…", run: onSignIn },
    "change-ref": { label: "Change branch or tag", run: onChangeRef },
    "add-ignore": { label: "Add ignore patterns", run: onAddIgnore },
    "open-on-github": { label: "Open on GitHub", href: repoUrl(repo) },
    report: { label: "Report a problem", href: REPORT_URL },
  };
  const shown = view.actions.flatMap((action) => {
    const row = table[action];
    return row.run === undefined && (row.href ?? null) === null
      ? []
      : [{ action, ...row }];
  });
  return (
    <div className="import-error">
      <div className="dialog-note is-danger has-icon">
        <GlyphIcon name="alert" size={16} />
        <div>
          <p className="dialog-note-title">{view.title}</p>
          <p className="dialog-note-text" role="alert">
            {view.message}
          </p>
        </div>
      </div>
      {shown.length === 0 ? null : (
        <div className="import-error-actions">
          {shown.map(({ action, label, run, href }) =>
            run === undefined ? (
              <a
                key={action}
                className="btn btn-ghost btn-sm"
                href={href ?? ""}
                target="_blank"
                rel="noreferrer"
              >
                <GlyphIcon name="external" size={16} />
                {label}
              </a>
            ) : (
              <button
                className="btn btn-secondary btn-sm"
                key={action}
                type="button"
                onClick={(event) => run(event.currentTarget)}
              >
                {label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
