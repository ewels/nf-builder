// A text field whose value can be written in more than one way (F-318, UX-41): plain text, a file name or pattern, or a
// Nextflow expression. Presentational: modes and text come in, `onChange({ mode, text })` goes out. The text is the
// unquoted content in every mode but Expression; the engine writes the quotes (AR-31).
import { switchMode, type ValueMode } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import "./field.css";

const MODE_LABEL: Record<ValueMode, string> = {
  file: "File",
  files: "Files",
  string: "Text",
  expression: "Expression",
};

export function ValueModeField({
  label,
  field,
  value,
  mode,
  modes,
  problem,
  hint,
  onChange,
}: {
  readonly label: string;
  /** The `data-field` of the text input: `section.row.part`. */
  readonly field: string;
  readonly value: string;
  readonly mode: ValueMode;
  readonly modes: readonly ValueMode[];
  readonly problem?: string;
  readonly hint?: string | null;
  readonly onChange: (next: { mode: ValueMode; text: string }) => void;
}): JSX.Element {
  const id = useId();
  const problemId = `${id}-problem`;
  const hintId = `${id}-hint`;
  const described = [
    problem === undefined ? null : problemId,
    hint ? hintId : null,
  ].filter((v) => v !== null);
  const pick = (to: ValueMode) =>
    onChange(switchMode({ mode, text: value }, to));
  const toggled = modes.length === 2;
  return (
    <span className="value-mode-field">
      <span className="value-mode-row">
        <input
          type="text"
          data-field={field}
          aria-label={label}
          aria-invalid={problem === undefined ? undefined : true}
          aria-describedby={
            described.length > 0 ? described.join(" ") : undefined
          }
          className={
            mode === "expression" ? "value-mode-mono popup-mono" : undefined
          }
          spellCheck={false}
          value={value}
          onChange={(event) => onChange({ mode, text: event.target.value })}
        />
        {toggled ? (
          <button
            type="button"
            className="value-mode-toggle"
            data-field={`${field}.mode`}
            aria-pressed={mode === "expression"}
            aria-label={`Expression for ${label}`}
            onClick={() =>
              pick(
                mode === "expression" ? (modes[0] as ValueMode) : "expression",
              )
            }
          >
            Expression
          </button>
        ) : (
          <select
            data-field={`${field}.mode`}
            aria-label={`Kind of ${label}`}
            value={mode}
            onChange={(event) => pick(event.target.value as ValueMode)}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {MODE_LABEL[m]}
              </option>
            ))}
          </select>
        )}
      </span>
      {hint ? (
        <span id={hintId} className="value-mode-hint">
          {hint}
        </span>
      ) : null}
      {problem === undefined ? null : (
        <span id={problemId} className="popup-problem">
          {problem}
        </span>
      )}
    </span>
  );
}
