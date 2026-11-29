// A closure's text in a small Monaco field (F-305, UX-41, LA-24). Until Monaco has loaded, or if it can't, a plain text
// area holds the same value and takes the same edits, so the form is usable at once and the Monaco chunk isn't part of
// the first load (QA-01). Presentational (AR-31).
import type { JSX } from "react";
import { Component, lazy, Suspense } from "react";

const ClosureEditor = lazy(() => import("./closure-editor"));

export interface ClosureFieldProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  /** The `data-field` of the field, as the form's other fields have. */
  readonly field: string;
  /** The message of a refusal about this field. */
  readonly invalid?: string;
}

function PlainArea(props: ClosureFieldProps): JSX.Element {
  return (
    <span className="closure-field">
      <textarea
        data-field={props.field}
        aria-label={props.label}
        aria-invalid={props.invalid === undefined ? undefined : true}
        className="popup-mono"
        rows={3}
        spellCheck={false}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.invalid === undefined ? null : (
        <span className="popup-problem">{props.invalid}</span>
      )}
    </span>
  );
}

/** A chunk that fails to load leaves the text area. */
class LoadBoundary extends Component<
  { readonly fallback: JSX.Element; readonly children: JSX.Element },
  { readonly failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function ClosureField(props: ClosureFieldProps): JSX.Element {
  const plain = <PlainArea {...props} />;
  return (
    <LoadBoundary fallback={plain}>
      <Suspense fallback={plain}>
        <ClosureEditor {...props} />
      </Suspense>
    </LoadBoundary>
  );
}
