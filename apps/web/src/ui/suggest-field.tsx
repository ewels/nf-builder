// A text field with suggestions (types, labels, factories): free text, with a custom list of matches under it that
// opens on focus. It replaces the browser's native `datalist`, which can't be styled.
import type { JSX } from "react";
import { ChevronIcon } from "../shell/icons";
import { Combobox } from "./combobox";
import "./controls.css";

export interface Suggestion {
  readonly value: string;
  /** A short note shown at the right of the row. */
  readonly hint?: string;
  readonly group?: string;
}

export function SuggestField({
  id,
  field,
  label,
  value,
  suggestions,
  onChange,
  placeholder,
  mono = false,
  invalid = false,
  describedBy,
  listLabel = "Suggestions",
}: {
  readonly id?: string;
  readonly field?: string;
  readonly label: string;
  readonly value: string;
  readonly suggestions: readonly Suggestion[];
  readonly onChange: (text: string) => void;
  readonly placeholder?: string;
  readonly mono?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly listLabel?: string;
}): JSX.Element {
  const q = value.trim().toLowerCase();
  // a value that is already one of the suggestions shows them all, so the list still offers the others
  const exact = suggestions.some((s) => s.value.toLowerCase() === q);
  const seen = new Set<string>();
  const options = suggestions
    .filter((s) => {
      if (seen.has(s.value)) return false;
      seen.add(s.value);
      return exact || q === "" || s.value.toLowerCase().includes(q);
    })
    .map((s) => ({
      value: s.value,
      label: s.value,
      description: s.hint,
      group: s.group,
    }));
  return (
    <span
      className={`suggest-field${mono ? " is-mono" : ""}`}
      data-invalid={invalid ? true : undefined}
    >
      <Combobox
        id={id}
        field={field}
        aria-label={label}
        listLabel={listLabel}
        inputValue={value}
        onInputChange={onChange}
        options={options}
        onPick={(o) => onChange(o.value)}
        placeholder={placeholder}
        openOnFocus
        clearOnEscape={false}
        emptyText={null}
        describedBy={describedBy}
        invalid={invalid}
      />
      <span className="select-chevron" aria-hidden="true">
        <ChevronIcon direction="down" />
      </span>
    </span>
  );
}
