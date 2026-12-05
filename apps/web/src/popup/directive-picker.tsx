// The directive picker of the edit popup (F-303, UX-41, UX-70): a search box over the catalogue's directives. Typing
// filters by name and summary; the arrow keys move through the matches and Enter adds the active one. It is the shared
// Combobox with its list always open (F-707, ADR 0098).
import type { DirectiveChoice } from "@nf-builder/engine";
import { type JSX, useId, useMemo, useState } from "react";
import { Combobox, highlightMatch } from "../ui/combobox";
import type { SelectOption } from "../ui/listbox";

export function DirectivePicker({
  choices,
  onPick,
}: {
  readonly choices: readonly DirectiveChoice[];
  readonly onPick: (choice: DirectiveChoice) => void;
}): JSX.Element {
  const id = useId();
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return choices.filter((c) =>
      words.every(
        (w) =>
          c.name.toLowerCase().includes(w) ||
          c.summary.toLowerCase().includes(w),
      ),
    );
  }, [choices, query]);
  const options: SelectOption[] = matches.map((c) => ({
    value: c.name,
    label: c.name,
  }));
  const summaryOf = (name: string) =>
    choices.find((c) => c.name === name)?.summary ?? "";
  return (
    <div className="directive-picker">
      <label
        id={`${id}-label`}
        htmlFor={`${id}-search`}
        className="directive-picker-label"
      >
        Add a directive
      </label>
      <Combobox
        id={`${id}-search`}
        aria-labelledby={`${id}-label`}
        listLabel="Directives"
        alwaysOpen
        placeholder="Search directives"
        inputValue={query}
        onInputChange={setQuery}
        options={options}
        onPick={(o) => {
          const choice = matches.find((c) => c.name === o.value);
          if (choice !== undefined) onPick(choice);
        }}
        renderOption={(o, q) => (
          <>
            <span className="directive-name">{highlightMatch(o.label, q)}</span>
            <span className="directive-summary">
              {highlightMatch(summaryOf(o.value), q)}
            </span>
          </>
        )}
        emptyText={<p className="directive-none">No directives match.</p>}
        countText={(n) => (n === 1 ? "1 directive" : `${n} directives`)}
      />
    </div>
  );
}
