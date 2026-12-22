// A text field that commits on Enter or blur when its text is valid and changed, and reverts on Escape (the pattern of the
// config form's fields, F-601). A multi-line field commits on blur only, so Enter keeps adding lines.
import { type JSX, useEffect, useRef, useState } from "react";
import { FormRow, type FormRowControl } from "../ui/form-row";

export function CommitField({
  label,
  value,
  multiline = false,
  disabled = false,
  focus = false,
  hint,
  mono = false,
  ariaLabel,
  check,
  normalise,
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
  /** The value is code or a pattern: set in the mono face. */
  readonly mono?: boolean;
  /** An accessible name that differs from the visible label. */
  readonly ariaLabel?: string;
  /** A message for text that can't be committed, else null. */
  readonly check?: (draft: string) => string | null;
  /** The form the text takes before it is compared and committed. */
  readonly normalise?: (draft: string) => string;
  readonly onCommit: (draft: string) => void;
  readonly onFocused?: () => void;
}): JSX.Element {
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
    const text = normalise?.(draft) ?? draft;
    if (text === value) {
      setDraft(null);
      setMessage(null);
      return;
    }
    const problem = check?.(text) ?? null;
    setMessage(problem);
    if (problem === null) onCommit(text);
  };
  const shared = (control: FormRowControl) => ({
    id: control.id,
    "aria-describedby": control.describedBy,
    ref,
    value: draft ?? value,
    disabled,
    "aria-label": ariaLabel,
    "aria-invalid": message !== null,
    className: mono ? "mono" : undefined,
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
  });
  return (
    <FormRow label={label} help={hint} error={message} announce>
      {(control) =>
        multiline ? (
          <textarea {...shared(control)} rows={3} />
        ) : (
          <input {...shared(control)} type="text" />
        )
      }
    </FormRow>
  );
}
