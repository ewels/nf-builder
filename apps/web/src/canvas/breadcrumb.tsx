import type { JSX } from "react";
import { type Crumb, fileLabel, type WorkflowTab } from "./canvas-store";

/** The path from the entry workflow to the open one, each ancestor a button that opens its tab (F-307, UX-50, QA-11). */
export function Breadcrumb({
  tab,
  onOpen,
}: {
  readonly tab: WorkflowTab;
  readonly onOpen: (crumb: Crumb) => void;
}): JSX.Element | null {
  if (tab.kind !== "workflow") return null;
  // the entry workflow has no name: "<file> / entry workflow", after the trail when it was reached through a call
  // (UX-50, ADR 0106)
  const entry = tab.workflow === null;
  return (
    <nav className="breadcrumb" aria-label="Workflow path">
      <ol>
        {(tab.trail ?? []).map((c) => (
          <li key={`${c.path}#${c.workflow ?? ""}`}>
            <button
              className="breadcrumb-link"
              type="button"
              onClick={() => onOpen(c)}
            >
              {c.label}
            </button>
            <span aria-hidden="true"> › </span>
          </li>
        ))}
        {entry ? (
          <li>
            <span className="breadcrumb-file">{fileLabel(tab.path)}</span>
            <span aria-hidden="true" className="breadcrumb-sep">
              {" / "}
            </span>
          </li>
        ) : null}
        <li aria-current="page">{entry ? "entry workflow" : tab.label}</li>
      </ol>
    </nav>
  );
}
