// The Configure tab of the edit popup for a named workflow (F-316, UX-41, UX-46, UX-51): name, description, takes and
// emits. A row has a name, a type (typed workflows only) and a description; an emit's value is shown, not edited, because
// it is connected on the canvas. Removing a row and renaming one update every call site when Apply is pressed.
// Presentational: it edits the draft through `onChange` and knows nothing of the engine (AR-31).
import type {
  FieldProblem,
  FormChoices,
  WorkflowForm,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { moved, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { RowList } from "./row-list";

export function WorkflowFormView({
  draft,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: WorkflowForm;
  readonly choices: FormChoices;
  /** The fields a refusal is about; each is marked and the first focused. */
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: WorkflowForm) => WorkflowForm) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text, area } = useFormFields(fields);
  const set = <K extends keyof WorkflowForm>(key: K, value: WorkflowForm[K]) =>
    onChange((d) => ({ ...d, [key]: value }));
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-section" disabled={disabled}>
        <legend>Name</legend>
        {text("name", null, "", "Workflow name", draft.name, (v) =>
          set("name", v),
        )}
      </fieldset>
      <fieldset className="popup-section" disabled={disabled}>
        <legend>Description</legend>
        {area(
          "description",
          "Description",
          draft.description,
          (v) => set("description", v),
          false,
          2,
        )}
      </fieldset>

      <div className="popup-lists" aria-disabled={disabled || undefined}>
        <RowList
          legend="Takes"
          noun="take"
          rows={draft.takes}
          label={(row, i) => row.name || `${i + 1}`}
          onAdd={() =>
            set("takes", [
              ...draft.takes,
              { origin: null, name: "", type: "", description: "" },
            ])
          }
          onRemove={(i) => set("takes", withoutAt(draft.takes, i))}
          onMove={(i, by) => set("takes", moved(draft.takes, i, by))}
          render={(row, i) => (
            <>
              {text("takes", i, "name", "Take name", row.name, (v) =>
                set("takes", replaceAt(draft.takes, i, { ...row, name: v })),
              )}
              {draft.typed
                ? text(
                    "takes",
                    i,
                    "type",
                    "Take type",
                    row.type,
                    (v) =>
                      set(
                        "takes",
                        replaceAt(draft.takes, i, { ...row, type: v }),
                      ),
                    { mono: true },
                  )
                : null}
              {text(
                "takes",
                i,
                "description",
                "Take description",
                row.description,
                (v) =>
                  set(
                    "takes",
                    replaceAt(draft.takes, i, { ...row, description: v }),
                  ),
              )}
            </>
          )}
        />
        <RowList
          legend="Emits"
          noun="emit"
          rows={draft.emits}
          label={(row, i) =>
            row.kind === "named" ? row.name || `${i + 1}` : `${i + 1}`
          }
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            set("emits", [
              ...draft.emits,
              {
                origin: null,
                kind: "named",
                name: "",
                type: "",
                value: null,
                description: "",
              },
            ])
          }
          onRemove={(i) => set("emits", withoutAt(draft.emits, i))}
          render={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                {text("emits", i, "name", "Emit name", row.name, (v) =>
                  set("emits", replaceAt(draft.emits, i, { ...row, name: v })),
                )}
                {draft.typed
                  ? text(
                      "emits",
                      i,
                      "type",
                      "Emit type",
                      row.type,
                      (v) =>
                        set(
                          "emits",
                          replaceAt(draft.emits, i, { ...row, type: v }),
                        ),
                      { mono: true },
                    )
                  : null}
                <span className="popup-field">
                  <span className="popup-field-label" aria-hidden="true">
                    Value
                  </span>
                  <code data-field={`emits.${i}.value`}>
                    {row.value ?? "null"}
                  </code>
                  <span className="popup-note">Connect it on the canvas.</span>
                </span>
                {text(
                  "emits",
                  i,
                  "description",
                  "Emit description",
                  row.description,
                  (v) =>
                    set(
                      "emits",
                      replaceAt(draft.emits, i, { ...row, description: v }),
                    ),
                )}
              </>
            )
          }
        />
      </div>
    </div>
  );
}
