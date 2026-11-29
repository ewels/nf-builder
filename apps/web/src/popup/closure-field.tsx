// A closure's text in a small Monaco field (F-305, UX-41, LA-24). A plain text area holds the value and takes the edits
// until Monaco is ready, and stays if Monaco can't be made, so the form is usable at once and the Monaco chunk isn't
// part of the first load (QA-01). The swap waits while the text area has the focus, so typing is never interrupted and
// no focus is lost. Presentational (AR-31).
import type { JSX } from "react";
import { Component, lazy, Suspense, useId, useState } from "react";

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

function PlainArea(
  props: ClosureFieldProps & {
    readonly messageId: string;
    readonly onFocusChange?: (focused: boolean) => void;
  },
): JSX.Element {
  return (
    <span className="closure-field">
      <textarea
        data-field={props.field}
        aria-label={props.label}
        aria-invalid={props.invalid === undefined ? undefined : true}
        aria-describedby={
          props.invalid === undefined ? undefined : props.messageId
        }
        className="popup-mono"
        rows={3}
        spellCheck={false}
        value={props.value}
        onFocus={() => props.onFocusChange?.(true)}
        onBlur={() => props.onFocusChange?.(false)}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.invalid === undefined ? null : (
        <span id={props.messageId} className="popup-problem">
          {props.invalid}
        </span>
      )}
    </span>
  );
}

/** A chunk that fails to load leaves the text area. */
class LoadBoundary extends Component<
  { readonly onFail: () => void; readonly children: JSX.Element },
  { readonly failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ClosureField(props: ClosureFieldProps): JSX.Element {
  const messageId = useId();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const shown = ready && !focused && !failed;
  return (
    <>
      {shown ? null : (
        <PlainArea
          {...props}
          messageId={messageId}
          onFocusChange={setFocused}
        />
      )}
      {failed ? null : (
        <LoadBoundary onFail={() => setFailed(true)}>
          <Suspense fallback={null}>
            <ClosureEditor
              {...props}
              messageId={messageId}
              visible={shown}
              onReady={() => setReady(true)}
              onFail={() => setFailed(true)}
            />
          </Suspense>
        </LoadBoundary>
      )}
    </>
  );
}
