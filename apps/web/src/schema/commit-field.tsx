// A text field that commits on Enter or blur when its text is valid and changed, and reverts on Escape (the pattern of the
// config form's fields, F-601). A multi-line field commits on blur only, so Enter keeps adding lines.
import { type JSX, useEffect, useId, useRef, useState } from "react";

export function CommitField({
  label,
  value,
  multiline = false,
  disabled = false,
  focus = false,
  hint,
  check,
  onCommit,
  onFocused,
}: {
  readonly label: string;
  readonly value: string;
  readonly multiline?: boolean;
  readonly disabled?: boolean;
  /** Take the focus once, when the field is on screen (Describe, F-312). */
  readonly focus?: boolean;
  readonly hint?: string;
  /** A message for text that can't be committed, else null. */
  readonly check?: (draft: string) => string | null;
  readonly onCommit: (draft: string) => void;
  readonly onFocused?: () => void;
}): JSX.Element {
  const id = useId();
  const messageId = `${id}-message`;
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the view moved on, so the draft is spent
  useEffect(() => {
    setDraft(null);
    setMessage(null);
  }, [value]);
  useEffect(() => {
    if (!focus) return;
    ref.current?.focus();
    onFocused?.();
  }, [focus, onFocused]);
  const finish = (): void => {
    if (draft === null) return;
    if (draft === value) {
      setDraft(null);
      return;
    }
    const problem = check?.(draft) ?? null;
    setMessage(problem);
    if (problem === null) onCommit(draft);
  };
  const shared = {
    id,
    ref,
    value: draft ?? value,
    disabled,
    "aria-invalid": message !== null,
    "aria-describedby": message !== null ? messageId : undefined,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: finish,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === "Enter" && !multiline) {
        e.preventDefault();
        finish();
      } else if (e.key === "Escape") {
        setDraft(null);
        setMessage(null);
      }
    },
  };
  return (
    <div className="schema-field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea {...shared} rows={3} />
      ) : (
        <input {...shared} type="text" />
      )}
      {hint === undefined ? null : <span className="schema-hint">{hint}</span>}
      {message === null ? null : (
        <span id={messageId} className="schema-field-error" role="alert">
          {message}
        </span>
      )}
    </div>
  );
}
