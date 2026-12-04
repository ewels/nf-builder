// The Configure tab of the edit popup for a function (F-323, UX-41): its name, a row per parameter, the return type and
// the body. A parameter the form can't model (`def`, a legacy type, a default) is shown as written. Changing the
// parameters changes every call when Apply is pressed. Presentational: it edits the draft through `onChange` (AR-31).
import type {
  FieldProblem,
  FormChoices,
  FunctionForm,
} from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { moved, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function FunctionFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: FunctionForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: FunctionForm) => FunctionForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, id, text, area } = useFormFields(fields);
  const typesId = useId();
  const set = (params: FunctionForm["params"]) =>
    onChange((d) => ({ ...d, params }));
  return (
    <div ref={root} className="configure-form">
      <datalist id={typesId}>
        {choices.types.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <fieldset className="popup-section" disabled={disabled}>
        <legend>Name</legend>
        {text("name", null, "", "Function name", draft.name, (v) =>
          onChange((d) => ({ ...d, name: v })),
        )}
      </fieldset>
      <div className="popup-lists" aria-disabled={disabled || undefined}>
        <RowList
          legend="Parameters"
          noun="parameter"
          rows={draft.params}
          label={(row, i) =>
            row.kind === "named" ? row.name || `${i + 1}` : `${i + 1}`
          }
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            set([
              ...draft.params,
              { origin: null, kind: "named", name: "", type: "" },
            ])
          }
          onRemove={(i) => set(withoutAt(draft.params, i))}
          onMove={(i, by) => set(moved(draft.params, i, by))}
          render={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                {text(
                  "parameters",
                  i,
                  "name",
                  "Parameter name",
                  row.name,
                  (v) => set(replaceAt(draft.params, i, { ...row, name: v })),
                )}
                {text(
                  "parameters",
                  i,
                  "type",
                  `Type of parameter ${row.name || i + 1}`,
                  row.type,
                  (v) => set(replaceAt(draft.params, i, { ...row, type: v })),
                  { list: typesId, mono: true },
                )}
              </>
            )
          }
        />
      </div>
      <fieldset className="popup-section" disabled={disabled}>
        <legend>Return type</legend>
        {draft.legacyReturn ? (
          <span className="popup-kept">
            <code>{draft.returnType}</code>
            <span className="popup-note">
              Written before the name. Edit it in the Code tab.
            </span>
          </span>
        ) : (
          text(
            "returnType",
            null,
            "",
            "Return type",
            draft.returnType,
            (v) => onChange((d) => ({ ...d, returnType: v })),
            { list: typesId, mono: true },
          )
        )}
      </fieldset>
      <fieldset className="popup-section" disabled={disabled}>
        <legend id={`${id}-body`}>Body</legend>
        {area(
          "body",
          "Body",
          draft.body,
          (v) => onChange((d) => ({ ...d, body: v })),
          true,
          8,
        )}
      </fieldset>
    </div>
  );
}
