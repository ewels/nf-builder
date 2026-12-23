// The frame every rail page shares (F-719, F-720, ADR 0131 and 0132): the page bar, the body and the problems panel.
import { type JSX, type ReactNode, Suspense, useEffect, useRef } from "react";
import { LoadBoundary } from "../code/load-boundary";
import { ProblemsPanel } from "../problems/problems-panel";
import { LoadingState } from "../ui/state";
import "./page.css";

export function PageFrame({
  title,
  path,
  picker,
  badge,
  actions,
  layout = "column",
  children,
}: {
  readonly title: string;
  readonly path?: string;
  /** In place of the path, where the page can work on more than one file. */
  readonly picker?: ReactNode;
  readonly badge?: {
    readonly tone: "neutral" | "success" | "warning" | "danger";
    readonly text: string;
  };
  /** At the right of the page bar. */
  readonly actions?: ReactNode;
  /** `fill` gives the body to its child: no padding and no scrolling of its own. */
  readonly layout?: "column" | "fill";
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <main className="page" aria-labelledby="page-title" tabIndex={-1}>
      <div className="page-bar">
        <h2 id="page-title" tabIndex={-1}>
          {title}
        </h2>
        {picker ??
          (path === undefined ? null : (
            <span className="page-path mono">{path}</span>
          ))}
        {badge === undefined ? null : (
          <span className={`badge badge-${badge.tone}`}>{badge.text}</span>
        )}
        {actions === undefined ? null : (
          <div className="page-actions">{actions}</div>
        )}
      </div>
      <div className="page-body" data-layout={layout}>
        {children}
      </div>
      <ProblemsPanel />
    </main>
  );
}

/** A page's lazy part: a loading line until its chunk is here, `message` when it can't load. */
export function LazyBody({
  message = "This page couldn't load.",
  children,
}: {
  readonly message?: string;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <LoadBoundary message={message}>
      <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
        {children}
      </Suspense>
    </LoadBoundary>
  );
}

/** The buttons of a missing page, a line on what they write beside them, and why one was refused. */
export function MissingActions({
  hint,
  error,
  children,
}: {
  readonly hint?: ReactNode;
  readonly error: string | null;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <>
      <div className="page-missing-action">
        {children}
        {hint === undefined ? null : <p className="page-hint">{hint}</p>}
      </div>
      {error === null ? null : (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * A page changes in place when its file appears or goes. If that took the focused control away (or disabled it), the
 * focus goes to the title (ADR 0132, QA-11).
 */
export function useKeepPageFocus(state: string): void {
  const last = useRef(state);
  useEffect(() => {
    if (last.current === state) return;
    last.current = state;
    const active = document.activeElement;
    if (
      active === null ||
      active === document.body ||
      active.matches(":disabled")
    )
      document.getElementById("page-title")?.focus();
  }, [state]);
}
