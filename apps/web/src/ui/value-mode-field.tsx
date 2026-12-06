// A text field whose value can be written in more than one way (F-318, UX-41): plain text, a file name or pattern, or a
// Nextflow expression. Presentational: modes and text come in, `onChange({ mode, text })` goes out. The text is the
// unquoted content in every mode but Expression; the engine writes the quotes (AR-31).
import { switchMode, type ValueMode } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import type { FormRowControl } from "./form-row";
import { Segmented } from "./segmented";
import "./field.css";

const MODE_LABEL: Record<ValueMode, string> = {
  file: "File",
  files: "Files",
  string: "String",
  expression: "Expr",
};

const MODE_PLACEHOLDER: Record<ValueMode, string> = {
  file: "e.g. *.html",
  files: "e.g. *.fq.gz",
  string: "text",
  expression: "e.g. task.cpus * 2",
};

export function ValueModeField({
  label,
  field,
  value,
  mode,
  modes,
  problem,
  hint,
  control,
  onChange,
  placeholder,
}: {
  readonly placeholder?: string;
  readonly label: string;
  /** The `data-field` of the text input: `section.row.part`. */
  readonly field: string;
  readonly value: string;
  readonly mode: ValueMode;
  readonly modes: readonly ValueMode[];
  readonly problem?: string;
  readonly hint?: string | null;
  /** Inside a `FormRow`: the input takes the row's id, description and invalid mark, and the row shows the message. */
  readonly control?: FormRowControl;
  readonly onChange: (next: { mode: ValueMode; text: string }) => void;
}): JSX.Element {
  const id = useId();
  const problemId = `${id}-problem`;
  const hintId = `${id}-hint`;
  const shownProblem = control === undefined ? problem : undefined;
  const described = [
    control?.describedBy ?? null,
    shownProblem === undefined ? null : problemId,
    hint ? hintId : null,
  ].filter((v) => v !== null);
  const pick = (to: ValueMode) =>
    onChange(switchMode({ mode, text: value }, to));
  return (
    <span className="value-mode-field">
      <span className="value-mode-row">
        <Segmented
          data-field={`${field}.mode`}
          aria-label={`Value mode for ${label}`}
          options={modes.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
          value={mode}
          onChange={pick}
        />
        <input
          type="text"
          id={control?.id}
          data-field={field}
          aria-label={label}
          aria-invalid={
            shownProblem === undefined && control?.invalid !== true
              ? undefined
              : true
          }
          aria-describedby={
            described.length > 0 ? described.join(" ") : undefined
          }
          className={mode === "expression" ? "popup-mono" : undefined}
          spellCheck={false}
          value={value}
          placeholder={placeholder ?? MODE_PLACEHOLDER[mode]}
          onChange={(event) => onChange({ mode, text: event.target.value })}
        />
      </span>
      {hint ? (
        <span id={hintId} className="value-mode-hint">
          {hint}
        </span>
      ) : null}
      {shownProblem === undefined ? null : (
        <span id={problemId} className="popup-problem">
          {shownProblem}
        </span>
      )}
    </span>
  );
}
