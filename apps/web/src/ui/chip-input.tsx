// A chip input (F-716, ADR 0103, FI-20): values shown as removable chips, with a text field to add more. Enter or a
// comma adds the trimmed draft, a comma-separated paste adds each part, empty and duplicate values are ignored, and
// Backspace on an empty field removes the last chip. Blur keeps the draft and does not commit it.
import { type JSX, type KeyboardEvent, useId, useState } from "react";
import "./controls.css";

export interface ChipInputProps {
  readonly id?: string;
  readonly describedBy?: string;
  /** The field name, such as "Keywords"; it names the group. */
  readonly label: string;
  readonly placeholder: string;
  readonly values: readonly string[];
  readonly disabled?: boolean;
  readonly onChange: (values: readonly string[]) => void;
}

/** Each comma-separated part of `text`, trimmed, added when it is not empty and not already there. */
export function addChips(
  text: string,
  values: readonly string[],
): readonly string[] {
  const next = [...values];
  for (const part of text.split(",")) {
    const value = part.trim();
    if (value !== "" && !next.includes(value)) next.push(value);
  }
  return next.length === values.length ? values : next;
}

/** What a key does to the draft and the chips; null when the key is not handled. */
export function chipKey(
  key: string,
  draft: string,
  values: readonly string[],
): { readonly values: readonly string[]; readonly draft: string } | null {
  if (key === "Enter" || key === ",")
    return { values: addChips(draft, values), draft: "" };
  if (key === "Backspace" && draft === "" && values.length > 0)
    return { values: values.slice(0, -1), draft };
  return null;
}

function chipKeyOf(value: string, index: number): string {
  return `${index}:${value}`;
}

export function ChipInput({
  id,
  describedBy,
  label,
  placeholder,
  values,
  disabled,
  onChange,
}: ChipInputProps): JSX.Element {
  const auto = useId();
  const [draft, setDraft] = useState("");
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const result = chipKey(event.key, draft, values);
    if (result === null) return;
    event.preventDefault();
    setDraft(result.draft);
    if (result.values !== values) onChange(result.values);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't wrap the chips and the field as one box
    <div
      role="group"
      aria-label={label}
      className="chip-input"
      data-disabled={disabled ? "" : undefined}
    >
      <ul>
        {values.map((value, index) => (
          <li key={chipKeyOf(value, index)} className="chip">
            <span>{value}</span>
            {disabled ? null : (
              <button
                type="button"
                className="chip-remove"
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((_, i) => i !== index))}
              >
                {"×"}
              </button>
            )}
          </li>
        ))}
      </ul>
      <input
        id={id ?? auto}
        type="text"
        aria-label={id === undefined ? `${label}: add` : undefined}
        aria-describedby={describedBy}
        placeholder={placeholder}
        value={draft}
        disabled={disabled}
        onChange={(event) => {
          const text = event.target.value;
          if (text.includes(",")) {
            const next = addChips(text, values);
            setDraft("");
            if (next !== values) onChange(next);
          } else setDraft(text);
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
