// The Configure tab of the edit popup for a legacy process (F-306, UX-41, UX-45, LA-10, LA-21): name, description, inputs
// and outputs as qualifier lines, directives, script and stub. There is no kind control and no migration: a legacy
// process stays legacy (ADR 0081). Presentational: it edits the draft through `onChange` and knows nothing of the
// engine's parser (AR-31).
import {
  type FieldProblem,
  type FormChoices,
  type LegacyInputRow,
  type LegacyOutputRow,
  type LegacyProcessForm,
  legacyInputName,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { moved, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { DirectivesSection, ScriptSections } from "./process-sections";
import { FALLBACK_QUALIFIERS, QualifiedLine } from "./qualifier-row";
import { RowList } from "./row-list";

type Draft = LegacyProcessForm;
export type DraftChange = (draft: Draft) => Draft;
type Qualified<R> = Extract<R, { kind: "qualified" }>;

const newInput = (): Qualified<LegacyInputRow> => ({
  origin: null,
  kind: "qualified",
  qualifier: "val",
  arg: "",
  options: "",
  components: [],
  description: "",
});

const newOutput = (): Qualified<LegacyOutputRow> => ({
  origin: null,
  kind: "qualified",
  qualifier: "path",
  arg: "",
  options: "",
  components: [],
  emit: "",
  optional: false,
  topic: "",
  description: "",
});

export function LegacyProcessFormView({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: Draft;
  readonly choices: FormChoices;
  /** The fields a refusal is about; each is marked and the first focused. */
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: DraftChange) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const ff = useFormFields(fields);
  const { root, text, area } = ff;
  const qualifiers = choices.qualifiers ?? FALLBACK_QUALIFIERS;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    onChange((d) => ({ ...d, [key]: value }));
  return (
    <div ref={root} className="configure-form">
      {draft.kept.length > 0 ? (
        <p className="popup-note">Kept as written: {draft.kept.join(", ")}</p>
      ) : null}

      <fieldset className="popup-section" disabled={disabled}>
        <legend>Name</legend>
        {text("name", null, "", "Process name", draft.name, (v) =>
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
          legend="Inputs"
          noun="input"
          rows={draft.inputs}
          label={(row, i) =>
            (row.kind === "qualified" ? legacyInputName(row) : "") || `${i + 1}`
          }
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() => set("inputs", [...draft.inputs, newInput()])}
          onRemove={(i) => set("inputs", withoutAt(draft.inputs, i))}
          onMove={(i, by) => set("inputs", moved(draft.inputs, i, by))}
          render={(row, i) => {
            if (row.kind !== "qualified") return null;
            const name = legacyInputName(row);
            return (
              <>
                <QualifiedLine
                  fields={ff}
                  section="inputs"
                  noun="input"
                  index={i}
                  name={name || `${i + 1}`}
                  line={row}
                  qualifiers={qualifiers.inputs}
                  onChange={(patch) =>
                    set(
                      "inputs",
                      replaceAt(draft.inputs, i, { ...row, ...patch }),
                    )
                  }
                />
                {name === ""
                  ? null
                  : text(
                      "inputs",
                      i,
                      "description",
                      "Input description",
                      row.description,
                      (v) =>
                        set(
                          "inputs",
                          replaceAt(draft.inputs, i, {
                            ...row,
                            description: v,
                          }),
                        ),
                    )}
              </>
            );
          }}
        />
        <RowList
          legend="Outputs"
          noun="output"
          rows={draft.outputs}
          label={(row, i) =>
            (row.kind === "qualified" ? row.emit : "") || `${i + 1}`
          }
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() => set("outputs", [...draft.outputs, newOutput()])}
          onRemove={(i) => set("outputs", withoutAt(draft.outputs, i))}
          onMove={(i, by) => set("outputs", moved(draft.outputs, i, by))}
          render={(row, i) => {
            if (row.kind !== "qualified") return null;
            const setRow = (patch: Partial<typeof row>) =>
              set("outputs", replaceAt(draft.outputs, i, { ...row, ...patch }));
            return (
              <>
                <QualifiedLine
                  fields={ff}
                  section="outputs"
                  noun="output"
                  index={i}
                  name={row.emit || `${i + 1}`}
                  line={row}
                  qualifiers={qualifiers.outputs}
                  onChange={(patch) => setRow(patch)}
                />
                {text("outputs", i, "emit", "Output emit name", row.emit, (v) =>
                  setRow({ emit: v }),
                )}
                <label className="popup-check">
                  <input
                    {...ff.field("outputs", i, "optional", "Output optional")
                      .props}
                    type="checkbox"
                    checked={row.optional}
                    onChange={(event) =>
                      setRow({ optional: event.target.checked })
                    }
                  />
                  Optional
                </label>
                {text("outputs", i, "topic", "Output topic", row.topic, (v) =>
                  setRow({ topic: v }),
                )}
                {text(
                  "outputs",
                  i,
                  "description",
                  "Output description",
                  row.description,
                  (v) => setRow({ description: v }),
                )}
              </>
            );
          }}
        />
        <DirectivesSection
          fields={ff}
          rows={draft.directives}
          choices={choices.directives}
          onChange={(rows) => set("directives", rows)}
        />
      </div>

      <ScriptSections
        fields={ff}
        script={draft.script}
        stub={draft.stub}
        disabled={disabled}
        onScript={(script) => set("script", script)}
        onStub={(stub) => set("stub", stub)}
      />
    </div>
  );
}
