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
  // the entry workflow has no name: "<file> / entry workflow" (UX-21, ADR 0103)
  if (tab.workflow === null)
    return (
      <nav className="breadcrumb" aria-label="Workflow path">
        <ol>
          <li>
            {fileLabel(tab.path)}
            <span aria-hidden="true" className="breadcrumb-sep">
              {" / "}
            </span>
          </li>
          <li aria-current="page">entry workflow</li>
        </ol>
      </nav>
    );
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
        <li aria-current="page">{tab.label}</li>
      </ol>
    </nav>
  );
}
