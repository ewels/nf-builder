import type { Diagnostic, DocumentationTarget } from "@nf-builder/engine";
import type { JSX, ReactNode } from "react";
import { Tooltip } from "../ui/tooltip";
import { QuotedText } from "./quoted-text";
import { SEVERITY_WORDS } from "./severity";
import { SeverityIcon } from "./severity-icon";

/**
 * One problem: a button that goes to it (severity, message, line and column, code) and, when the problem is fixable, a
 * button that applies its quick fix or, for a documentation suggestion, opens the place to describe it (F-312; it takes the
 * fix button's place, so the row has one extra stop at most). `index` is the row's place in the list, for the panel's focus handling.
 */
export function ProblemRow({
  diagnostic: d,
  index,
  tabIndexGo,
  tabIndexFix,
  applying,
  onGo,
  onFix,
  onDescribe,
  onAction,
  target,
  onFocusPart,
  readOnly = false,
}: {
  readonly diagnostic: Diagnostic;
  readonly index: number;
  readonly tabIndexGo: 0 | -1;
  readonly tabIndexFix: 0 | -1;
  readonly applying: boolean;
  readonly onGo: () => void;
  readonly onFix: () => void;
  readonly onDescribe: () => void;
  /** Runs the row's own action (Regenerate… for an out-of-date metro map, F-607, FI-52); the row offers one only with `diagnostic.action`. */
  readonly onAction?: () => void;
  /** Where the row's Describe action goes, when it has one (F-312); it words the button. */
  readonly target?: DocumentationTarget;
  readonly onFocusPart: (part: "go" | "fix") => void;
  /** Below 1024 px (F-703, UX-04): the quick-fix and Describe… buttons aren't offered. */
  readonly readOnly?: boolean;
}): JSX.Element {
  const messageId = `problem-message-${index}`;
  const action: {
    label: ReactNode;
    run: () => void;
    popup: boolean;
  } | null =
    d.fix !== undefined
      ? { label: <QuotedText text={d.fix.title} />, run: onFix, popup: false }
      : d.action !== undefined && onAction !== undefined
        ? { label: "Regenerate…", run: onAction, popup: true }
        : d.open !== undefined && target !== undefined
          ? {
              label: target.kind === "popup" ? "Describe…" : "Show in code",
              run: onDescribe,
              popup: target.kind === "popup",
            }
          : null;
  return (
    <li className={`problem-row is-${d.severity}`}>
      <Tooltip
        text={d.message}
        side={index === 0 ? "bottom" : "top"}
        describe={false}
      >
        <button
          type="button"
          className="problem-go"
          data-problem-index={index}
          data-part="go"
          tabIndex={tabIndexGo}
          onClick={onGo}
          onFocus={() => onFocusPart("go")}
        >
          <span className="problem-severity">
            <SeverityIcon severity={d.severity} />
            {SEVERITY_WORDS[d.severity]}
          </span>
          <span className="problem-message" id={messageId}>
            {d.message}
          </span>
          <span
            className="problem-location"
            title={`Line ${d.range.line}, column ${d.range.column}`}
          >
            {d.range.line}:{d.range.column}
          </span>
          <span className="problem-code">{d.code}</span>
        </button>
      </Tooltip>
      {action === null || readOnly ? null : (
        <button
          type="button"
          className="btn btn-secondary btn-sm problem-fix"
          data-problem-index={index}
          data-part="fix"
          tabIndex={tabIndexFix}
          aria-disabled={d.fix !== undefined && applying ? true : undefined}
          aria-haspopup={action.popup ? "dialog" : undefined}
          aria-describedby={d.fix === undefined ? messageId : undefined}
          onClick={d.fix !== undefined && applying ? undefined : action.run}
          onFocus={() => onFocusPart("fix")}
        >
          {action.label}
        </button>
      )}
    </li>
  );
}
