// The Configure tab of the edit popup for a channel factory (F-305, UX-41, LA-25): the factory from the catalogue and its
// arguments, each in Text or Expression mode. The namespace is shown, not edited. Presentational (AR-31).
import type {
  FactoryForm,
  FieldProblem,
  FormChoices,
} from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { movedTo, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function FactoryFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: FactoryForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: FactoryForm) => FactoryForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text, valued } = useFormFields(fields);
  const factoriesId = useId();
  const set = (args: FactoryForm["args"]) => onChange((d) => ({ ...d, args }));
  return (
    <div ref={root} className="configure-form">
      <datalist id={factoriesId}>
        {(choices.factories ?? []).map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow
            label="Factory"
            help={
              <span className="popup-note">Called on {draft.namespace}.</span>
            }
          >
            {(c) =>
              text(
                "factory",
                null,
                "",
                "Channel factory",
                draft.factory,
                (v) => onChange((d) => ({ ...d, factory: v })),
                { list: factoriesId, mono: true, inline: true, id: c.id },
              )
            }
          </FormRow>
        </section>
        <RowList
          legend="Arguments"
          section="arguments"
          noun="argument"
          layout="keyed"
          rows={draft.args}
          label={(row) => row.name}
          onAdd={() =>
            set([
              ...draft.args,
              { origin: null, name: "", mode: "string", value: "" },
            ])
          }
          onRemove={(i) => set(withoutAt(draft.args, i))}
          onMove={(from, to) => set(movedTo(draft.args, from, to))}
          render={(row, i) => (
            <>
              {text(
                "arguments",
                i,
                "name",
                `Name of argument ${i + 1} (empty for a positional one)`,
                row.name,
                (v) => set(replaceAt(draft.args, i, { ...row, name: v })),
                { mono: true, inline: true },
              )}
              {valued(
                "arguments",
                i,
                "value",
                `Value of argument ${row.name || i + 1}`,
                { mode: row.mode, text: row.value },
                ["string", "expression"],
                (next) =>
                  set(
                    replaceAt(draft.args, i, {
                      ...row,
                      mode: next.mode as "string" | "expression",
                      value: next.text,
                    }),
                  ),
              )}
            </>
          )}
        />
      </fieldset>
    </div>
  );
}
