// Presentational states for a whole view (F-709, design "Empty, loading and error states"): no logic, no store.
import type { JSX, ReactNode } from "react";
import { GlyphIcon, type GlyphName } from "../shell/icons";
import "./state.css";

/** Nothing to show yet: an icon tile, a heading, one line and at most one action. */
export function EmptyState(props: {
  readonly icon?: GlyphName;
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <div className="state state-empty">
      {props.icon === undefined ? null : (
        <span className="state-tile">
          <GlyphIcon name={props.icon} size={20} />
        </span>
      )}
      <h3 className="state-title">{props.title}</h3>
      {props.children === undefined ? null : (
        <p className="state-text hint">{props.children}</p>
      )}
      {props.action}
    </div>
  );
}

/** Something is loading: a live status with a spinner that assistive technology skips, stacked above the text unless `inline`. */
export function LoadingState(props: {
  readonly children: ReactNode;
  readonly inline?: true;
}): JSX.Element {
  return (
    <div
      className={`state state-loading${props.inline ? " is-inline" : ""}`}
      role="status"
    >
      <span className="spinner" aria-hidden="true" />
      <span>{props.children}</span>
    </div>
  );
}

/** Something failed: an alert, and at most one action. */
export function ErrorState(props: {
  readonly children: ReactNode;
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <div className="state state-error" role="alert">
      <p className="state-text">{props.children}</p>
      {props.action}
    </div>
  );
}
