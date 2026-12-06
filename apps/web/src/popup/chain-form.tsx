// The Configure tab of the edit popup for an operator chain (F-305, UX-41, LA-24): the receiver, shown and not edited
// (it is connected on the canvas), and a row per operator step with its arguments and its closure in a small Monaco
// field. A step the form can't model is shown as written. Presentational (AR-31).
import type { ChainForm, FieldProblem, FormChoices } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { ClosureField } from "./closure-field";
import {
  fieldName,
  movedTo,
  replaceAt,
  useFormFields,
  withoutAt,
} from "./form-fields";
import { RowList } from "./row-list";

export function ChainFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: ChainForm;
  readonly choices: FormChoices;
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: ChainForm) => ChainForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, id, problems, text } = useFormFields(fields);
  const operatorsId = useId();
  const set = (steps: ChainForm["steps"]) => onChange((d) => ({ ...d, steps }));
  const sectionProblem = problems.get("steps");
  return (
    <div ref={root} className="configure-form">
      <datalist id={operatorsId}>
        {(choices.operators ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow label="Receiver">
            {() => (
              <span className="popup-note">
                <code>{draft.receiver}</code> is connected on the canvas.
              </span>
            )}
          </FormRow>
        </section>
        <RowList
          legend="Operators"
          section="steps"
          noun="operator"
          field="steps"
          problem={
            sectionProblem === undefined ? undefined : (
              <span id={`${id}-msg-steps`} className="popup-problem">
                {sectionProblem}
              </span>
            )
          }
          rows={draft.steps}
          label={(row, i) => (row.kind === "step" ? row.operator : "")}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            set([
              ...draft.steps,
              {
                origin: null,
                kind: "step",
                operator: "",
                args: "",
                closure: null,
              },
            ])
          }
          onRemove={(i) => set(withoutAt(draft.steps, i))}
          onMove={(from, to) => set(movedTo(draft.steps, from, to))}
          render={(row, i) =>
            row.kind !== "step" ? null : (
              <>
                {text(
                  "steps",
                  i,
                  "operator",
                  `Operator of step ${i + 1}`,
                  row.operator,
                  (v) =>
                    set(replaceAt(draft.steps, i, { ...row, operator: v })),
                  { list: operatorsId, mono: true, inline: true },
                )}
                {text(
                  "steps",
                  i,
                  "args",
                  `Arguments of ${row.operator || `step ${i + 1}`}`,
                  row.args,
                  (v) => set(replaceAt(draft.steps, i, { ...row, args: v })),
                  { mono: true, inline: true },
                )}
              </>
            )
          }
          description={(row, i) =>
            row.kind !== "step" ? null : (
              <>
                {row.closure === null ? (
                  <button
                    type="button"
                    className="btn btn-ghost popup-add"
                    onClick={() =>
                      set(replaceAt(draft.steps, i, { ...row, closure: "" }))
                    }
                  >
                    {`Add closure to ${row.operator || `step ${i + 1}`}`}
                  </button>
                ) : (
                  <>
                    <ClosureField
                      value={row.closure}
                      label={`Closure of ${row.operator || `step ${i + 1}`}`}
                      field={fieldName("steps", i, "closure")}
                      invalid={problems.get(fieldName("steps", i, "closure"))}
                      onChange={(v) =>
                        set(replaceAt(draft.steps, i, { ...row, closure: v }))
                      }
                    />
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() =>
                        set(
                          replaceAt(draft.steps, i, { ...row, closure: null }),
                        )
                      }
                    >
                      {`Remove closure of ${row.operator || `step ${i + 1}`}`}
                    </button>
                  </>
                )}
              </>
            )
          }
        />
      </fieldset>
    </div>
  );
}
