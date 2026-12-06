// The 14 px severity icons of the Problems artboard (F-717, QA-12): a circled !, a triangled !, a circled i. Decorative:
// the severity word sits beside them, so colour and shape are never the only cue.
import type { Diagnostic } from "@nf-builder/engine";
import type { JSX } from "react";

const PATHS: Record<Diagnostic["severity"], string> = {
  error: "M8 2a6 6 0 110 12A6 6 0 018 2zM8 5v3.5M8 11v.5",
  warning: "M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.5",
  suggestion: "M8 2a6 6 0 110 12A6 6 0 018 2zM8 7.5V11M8 5v.5",
};

export function SeverityIcon({
  severity,
}: {
  readonly severity: Diagnostic["severity"];
}): JSX.Element {
  return (
    <svg
      className="severity-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-severity-icon={severity}
    >
      <path d={PATHS[severity]} />
    </svg>
  );
}
