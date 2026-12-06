// The Configure tab of the edit popup for the params block (F-305, UX-41, LA-26): a row per param with a name, a type and
// a default in Text or Expression mode. A rename follows the reads in the scripts, the schema entry and the config assignments when Apply is pressed
// (ADR 0084, F-602). Presentational: it edits the draft through `onChange` (AR-31).
import type { FieldProblem, FormChoices, ParamsForm } from "@nf-builder/engine";
import type { JSX } from "react";
import { replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function ParamsFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: ParamsForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: ParamsForm) => ParamsForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text, valued } = useFormFields(fields);
  const typesId = choices.types.map((t) => ({ value: t }));
  const set = (params: ParamsForm["params"]) =>
    onChange((d) => ({ ...d, params }));
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-form" disabled={disabled}>
        <RowList
          legend="Params"
          section="params"
          noun="param"
          head={["Name", "Type", "Default"]}
          layout="triple"
          rows={draft.params}
          label={(row) => row.name}
          onAdd={() =>
            set([
              ...draft.params,
              {
                origin: null,
                name: "",
                type: "String",
                mode: "string",
                value: null,
              },
            ])
          }
          onRemove={(i) => set(withoutAt(draft.params, i))}
          onMove={(next) => set(next)}
          render={(row, i) => (
            <>
              {text(
                "params",
                i,
                "name",
                "Param name",
                row.name,
                (v) => set(replaceAt(draft.params, i, { ...row, name: v })),
                { mono: true, placeholder: "e.g. outdir" },
              )}
              {text(
                "params",
                i,
                "type",
                `Type of param ${row.name || i + 1}`,
                row.type,
                (v) => set(replaceAt(draft.params, i, { ...row, type: v })),
                {
                  suggestions: typesId,
                  mono: true,
                  placeholder: "e.g. String",
                },
              )}
              {valued(
                "params",
                i,
                "value",
                `Default of param ${row.name || i + 1}`,
                { mode: row.mode, text: row.value ?? "" },
                ["string", "expression"],
                (next) =>
                  set(
                    replaceAt(draft.params, i, {
                      ...row,
                      mode: next.mode as "string" | "expression",
                      // no text in Expression mode is no default
                      value:
                        next.text === "" && next.mode === "expression"
                          ? null
                          : next.text,
                    }),
                  ),
                undefined,
                "no default",
              )}
            </>
          )}
        />
        <p className="popup-note">
          Renaming a param renames its reads in the scripts, its entry in
          nextflow_schema.json, and its reads and assignments in the config
          files.
        </p>
      </fieldset>
    </div>
  );
}
