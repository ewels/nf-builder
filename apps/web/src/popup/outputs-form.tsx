// The Configure tab of the edit popup for the output block (F-305, UX-41, LA-26): a row per output with a name, a type
// and a published path. What the entry workflow publishes under the name is shown, not edited (it is connected on the
// canvas). A new output comes from the palette (F-314). Presentational: it edits the draft through `onChange` (AR-31).
import type {
  FieldProblem,
  FormChoices,
  OutputsForm,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function OutputsFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: OutputsForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: OutputsForm) => OutputsForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text } = useFormFields(fields);
  const typesId = [...choices.types, "Channel<Path>", "Channel<String>"].map(
    (t) => ({ value: t }),
  );
  const set = (outputs: OutputsForm["outputs"]) =>
    onChange((d) => ({ ...d, outputs }));
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-form" disabled={disabled}>
        <RowList
          legend="Outputs"
          section="outputs"
          noun="output"
          head={["Name", "Type"]}
          rows={draft.outputs}
          label={(row) => row.name}
          onRemove={(i) => set(withoutAt(draft.outputs, i))}
          render={(row, i) => (
            <>
              {text(
                "outputs",
                i,
                "name",
                "Output name",
                row.name,
                (v) => set(replaceAt(draft.outputs, i, { ...row, name: v })),
                { mono: true },
              )}
              {text(
                "outputs",
                i,
                "type",
                `Type of output ${row.name || i + 1}`,
                row.type,
                (v) => set(replaceAt(draft.outputs, i, { ...row, type: v })),
                { suggestions: typesId, mono: true },
              )}
            </>
          )}
          description={(row, i) => (
            <>
              {row.custom ? (
                <p className="popup-note">
                  The body of {row.name} is kept as written. Edit it in the Code
                  tab.
                </p>
              ) : (
                text(
                  "outputs",
                  i,
                  "path",
                  `Published path of output ${row.name || i + 1}`,
                  row.path,
                  (v) => set(replaceAt(draft.outputs, i, { ...row, path: v })),
                )
              )}
              <p className="popup-note">
                {row.source === null
                  ? "Nothing publishes it yet."
                  : `Published from ${row.source}`}
              </p>
            </>
          )}
        />
      </fieldset>
    </div>
  );
}
