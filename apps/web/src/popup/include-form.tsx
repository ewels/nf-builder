// The Configure tab of the edit popup for an include (F-323, UX-41): its source and a row per entry with a name and an
// alias. A registry module or plugin source is shown, not edited; a plugin's entries can't be checked, so they are
// shown too. Changing an alias renames its uses in the file when Apply is pressed. Presentational (AR-31).
import type {
  FieldProblem,
  FormChoices,
  IncludeForm,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { FormRow } from "../ui/form-row";
import { replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function IncludeFormView({
  draft,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: IncludeForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: IncludeForm) => IncludeForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, id, text } = useFormFields(fields);
  const set = (entries: IncludeForm["entries"]) =>
    onChange((d) => ({ ...d, entries }));
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-form" disabled={disabled}>
        <fieldset
          className="popup-bare popup-section"
          disabled={draft.sourceReadOnly}
          aria-describedby={draft.sourceReadOnly ? `${id}-source` : undefined}
        >
          <FormRow label="Source">
            {(c) =>
              text(
                "source",
                null,
                "",
                "Include source",
                draft.source,
                (v) => onChange((d) => ({ ...d, source: v })),
                { mono: true, inline: true, id: c.id },
              )
            }
          </FormRow>
          {draft.sourceReadOnly ? (
            <span id={`${id}-source`} className="popup-note">
              {draft.entriesReadOnly
                ? "A plugin's source and entries can't be changed here. Edit them in the Code tab."
                : "A registry module's source can't be changed here. Edit it in the Code tab."}
            </span>
          ) : null}
        </fieldset>
        <fieldset className="popup-bare" disabled={draft.entriesReadOnly}>
          <RowList
            legend="Entries"
            section="entries"
            noun="entry"
            head={
              <>
                <span>Name</span>
                <span>Alias</span>
              </>
            }
            field="entries"
            rows={draft.entries}
            label={(row) => row.name}
            onAdd={
              draft.entriesReadOnly
                ? undefined
                : () =>
                    set([
                      ...draft.entries,
                      { origin: null, name: "", alias: "" },
                    ])
            }
            onRemove={(i) => set(withoutAt(draft.entries, i))}
            render={(row, i) => (
              <>
                {text(
                  "entries",
                  i,
                  "name",
                  "Entry name",
                  row.name,
                  (v) => set(replaceAt(draft.entries, i, { ...row, name: v })),
                  { mono: true, inline: true },
                )}
                {text(
                  "entries",
                  i,
                  "alias",
                  `Alias of entry ${row.name || i + 1}`,
                  row.alias,
                  (v) => set(replaceAt(draft.entries, i, { ...row, alias: v })),
                  { mono: true, inline: true },
                )}
              </>
            )}
          />
        </fieldset>
      </fieldset>
    </div>
  );
}
