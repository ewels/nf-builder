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
import { FormRow } from "../ui/form-row";
import { movedTo, replaceAt, useFormFields, withoutAt } from "./form-fields";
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
  const { root, id, problems, text, area } = useFormFields(fields);
  const sectionProblem = (name: "takes" | "emits") => {
    const message = problems.get(name);
    return message === undefined ? undefined : (
      <span id={`${id}-msg-${name}`} className="popup-problem">
        {message}
      </span>
    );
  };
  const set = <K extends keyof WorkflowForm>(key: K, value: WorkflowForm[K]) =>
    onChange((d) => ({ ...d, [key]: value }));
  const head = (
    <>
      <span>Name</span>
      {draft.typed ? <span>Type</span> : null}
    </>
  );
  const layout = draft.typed ? "pair" : "single";
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow label="Name">
            {(c) =>
              text(
                "name",
                null,
                "",
                "Workflow name",
                draft.name,
                (v) => set("name", v),
                { mono: true, inline: true, id: c.id },
              )
            }
          </FormRow>
          <FormRow label="Description">
            {(c) =>
              area(
                "description",
                "Description",
                draft.description,
                (v) => set("description", v),
                false,
                2,
                c.id,
              )
            }
          </FormRow>
        </section>

        <RowList
          legend="Takes"
          section="takes"
          noun="take"
          layout={layout}
          head={head}
          field="takes"
          problem={sectionProblem("takes")}
          rows={draft.takes}
          label={(row) => row.name}
          onAdd={() =>
            set("takes", [
              ...draft.takes,
              { origin: null, name: "", type: "", description: "" },
            ])
          }
          onRemove={(i) => set("takes", withoutAt(draft.takes, i))}
          onMove={(from, to) => set("takes", movedTo(draft.takes, from, to))}
          render={(row, i) => (
            <>
              {text(
                "takes",
                i,
                "name",
                "Take name",
                row.name,
                (v) =>
                  set("takes", replaceAt(draft.takes, i, { ...row, name: v })),
                { mono: true, inline: true },
              )}
              {draft.typed
                ? text(
                    "takes",
                    i,
                    "type",
                    `Type of take ${row.name || i + 1}`,
                    row.type,
                    (v) =>
                      set(
                        "takes",
                        replaceAt(draft.takes, i, { ...row, type: v }),
                      ),
                    { mono: true, inline: true },
                  )
                : null}
            </>
          )}
          description={(row, i) =>
            text(
              "takes",
              i,
              "description",
              `Description of take ${row.name || i + 1}`,
              row.description,
              (v) =>
                set(
                  "takes",
                  replaceAt(draft.takes, i, { ...row, description: v }),
                ),
              { inline: true },
            )
          }
        />
        <RowList
          legend="Emits"
          section="emits"
          noun="emit"
          layout={layout}
          head={head}
          field="emits"
          problem={sectionProblem("emits")}
          rows={draft.emits}
          label={(row) => (row.kind === "named" ? row.name : "")}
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
                {text(
                  "emits",
                  i,
                  "name",
                  "Emit name",
                  row.name,
                  (v) =>
                    set(
                      "emits",
                      replaceAt(draft.emits, i, { ...row, name: v }),
                    ),
                  { mono: true, inline: true },
                )}
                {draft.typed
                  ? text(
                      "emits",
                      i,
                      "type",
                      `Type of emit ${row.name || i + 1}`,
                      row.type,
                      (v) =>
                        set(
                          "emits",
                          replaceAt(draft.emits, i, { ...row, type: v }),
                        ),
                      { mono: true, inline: true },
                    )
                  : null}
              </>
            )
          }
          description={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                <fieldset
                  className="popup-field popup-emit-value"
                  aria-describedby={`${id}-connect-${i}`}
                >
                  <legend id={`${id}-value-${i}`} className="popup-field-label">
                    {`Value of emit ${row.name || i + 1}`}
                  </legend>
                  <code data-field={`emits.${i}.value`}>
                    {row.value ?? "null"}
                  </code>
                  <span id={`${id}-connect-${i}`} className="popup-note">
                    Connect it on the canvas.
                  </span>
                </fieldset>
                {text(
                  "emits",
                  i,
                  "description",
                  `Description of emit ${row.name || i + 1}`,
                  row.description,
                  (v) =>
                    set(
                      "emits",
                      replaceAt(draft.emits, i, { ...row, description: v }),
                    ),
                  { inline: true },
                )}
              </>
            )
          }
        />
      </fieldset>
    </div>
  );
}
