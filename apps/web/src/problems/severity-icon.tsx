// The 14 px severity icons of the Problems artboard (F-717, QA-12): a circled !, a triangled !, a circled i. Decorative:
// the severity word sits beside them, so colour and shape are never the only cue.
import type { Diagnostic } from "@nf-builder/engine";
import type { JSX } from "react";
import { GLYPH_PATHS } from "../shell/icons";

const PATHS: Record<Diagnostic["severity"], string> = {
  error: GLYPH_PATHS.alert,
  warning: GLYPH_PATHS.warning,
  suggestion: GLYPH_PATHS.info,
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
