// The Configure tab of the edit popup for a function (F-323, UX-41): its name, a row per parameter, the return type and
// the body. A parameter the form can't model (`def`, a legacy type, a default) is shown as written. Changing the
// parameters changes every call when Apply is pressed. Presentational: it edits the draft through `onChange` (AR-31).
import type {
  FieldProblem,
  FormChoices,
  FunctionForm,
} from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { movedTo, replaceAt, useFormFields, withoutAt } from "./form-fields";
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
  const { root, text, area } = useFormFields(fields);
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
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow label="Name">
            {(c) =>
              text(
                "name",
                null,
                "",
                "Function name",
                draft.name,
                (v) => onChange((d) => ({ ...d, name: v })),
                { mono: true, inline: true, id: c.id },
              )
            }
          </FormRow>
        </section>
        <RowList
          legend="Parameters"
          section="parameters"
          noun="parameter"
          head={
            <>
              <span>Name</span>
              <span>Type</span>
            </>
          }
          rows={draft.params}
          label={(row, i) => (row.kind === "named" ? row.name : "")}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            set([
              ...draft.params,
              { origin: null, kind: "named", name: "", type: "" },
            ])
          }
          onRemove={(i) => set(withoutAt(draft.params, i))}
          onMove={(from, to) => set(movedTo(draft.params, from, to))}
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
                  { mono: true, inline: true },
                )}
                {text(
                  "parameters",
                  i,
                  "type",
                  `Type of parameter ${row.name || i + 1}`,
                  row.type,
                  (v) => set(replaceAt(draft.params, i, { ...row, type: v })),
                  { list: typesId, mono: true, inline: true },
                )}
              </>
            )
          }
        />
        <section className="popup-section">
          <FormRow label="Return type">
            {(c) =>
              draft.legacyReturn ? (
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
                  { list: typesId, mono: true, inline: true, id: c.id },
                )
              )
            }
          </FormRow>
          <FormRow label="Body">
            {(c) =>
              area(
                "body",
                "Body",
                draft.body,
                (v) => onChange((d) => ({ ...d, body: v })),
                true,
                8,
                c.id,
              )
            }
          </FormRow>
        </section>
      </fieldset>
    </div>
  );
}
