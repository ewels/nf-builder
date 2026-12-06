// The Configure tab of the edit popup for a record (F-323, UX-41): its name and a row per field with a name and a type.
// A field renamed here doesn't change the code that reads it; lint reports the reads of values typed as the record.
// Presentational: it edits the draft through `onChange` and knows nothing of the engine (AR-31).
import type { FieldProblem, FormChoices, RecordForm } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { movedTo, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function RecordFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: RecordForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: RecordForm) => RecordForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text } = useFormFields(fields);
  const typesId = useId();
  const set = (next: RecordForm["fields"]) =>
    onChange((d) => ({ ...d, fields: next }));
  return (
    <div ref={root} className="configure-form">
      <datalist id={typesId}>
        {choices.types.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow label="Name">
            {(c) =>
              text(
                "name",
                null,
                "",
                "Record name",
                draft.name,
                (v) => onChange((d) => ({ ...d, name: v })),
                { mono: true, inline: true, id: c.id },
              )
            }
          </FormRow>
        </section>
        <RowList
          legend="Fields"
          section="fields"
          noun="field"
          head={
            <>
              <span>Name</span>
              <span>Type</span>
            </>
          }
          rows={draft.fields}
          label={(row) => row.name}
          onAdd={() =>
            set([...draft.fields, { origin: null, name: "", type: "String" }])
          }
          onRemove={(i) => set(withoutAt(draft.fields, i))}
          onMove={(from, to) => set(movedTo(draft.fields, from, to))}
          render={(row, i) => (
            <>
              {text(
                "fields",
                i,
                "name",
                "Field name",
                row.name,
                (v) => set(replaceAt(draft.fields, i, { ...row, name: v })),
                { mono: true, inline: true },
              )}
              {text(
                "fields",
                i,
                "type",
                `Type of field ${row.name || i + 1}`,
                row.type,
                (v) => set(replaceAt(draft.fields, i, { ...row, type: v })),
                { list: typesId, mono: true, inline: true },
              )}
            </>
          )}
        >
          <span className="popup-note">
            Renaming a field doesn't change the code that reads it. Lint reports
            reads of values typed as this record.
          </span>
        </RowList>
      </fieldset>
    </div>
  );
}
