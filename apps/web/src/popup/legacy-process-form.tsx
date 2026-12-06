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
import { FormRow } from "../ui/form-row";
import { movedTo, replaceAt, useFormFields, withoutAt } from "./form-fields";
import { DirectivesSection, ScriptSections } from "./process-sections";
import { FALLBACK_QUALIFIERS, QualifiedLine } from "./qualifier-row";
import { RowList } from "./row-list";

type Draft = LegacyProcessForm;
export type DraftChange = (draft: Draft) => Draft;
type Qualified<R> = Extract<R, { kind: "qualified" }>;

const QUALIFIED_HEAD = (
  <>
    <span>Qualifier</span>
    <span>Value</span>
    <span>Options</span>
  </>
);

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
      <fieldset className="popup-form" disabled={disabled}>
        {draft.kept.length > 0 ? (
          <p className="popup-note">Kept as written: {draft.kept.join(", ")}</p>
        ) : null}

        <section className="popup-section">
          <FormRow label="Name">
            {(c) =>
              text(
                "name",
                null,
                "",
                "Process name",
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
          legend="Inputs"
          section="inputs"
          noun="input"
          layout="qualified"
          rows={draft.inputs}
          head={QUALIFIED_HEAD}
          label={(row) =>
            row.kind === "qualified" ? legacyInputName(row) : ""
          }
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() => set("inputs", [...draft.inputs, newInput()])}
          onRemove={(i) => set("inputs", withoutAt(draft.inputs, i))}
          onMove={(from, to) => set("inputs", movedTo(draft.inputs, from, to))}
          render={(row, i) =>
            row.kind !== "qualified" ? null : (
              <QualifiedLine
                fields={ff}
                section="inputs"
                noun="input"
                index={i}
                name={legacyInputName(row) || `${i + 1}`}
                line={row}
                qualifiers={qualifiers.inputs}
                onChange={(patch) =>
                  set(
                    "inputs",
                    replaceAt(draft.inputs, i, { ...row, ...patch }),
                  )
                }
              />
            )
          }
          description={(row, i) =>
            row.kind !== "qualified" || legacyInputName(row) === ""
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
                      replaceAt(draft.inputs, i, { ...row, description: v }),
                    ),
                  { inline: true },
                )
          }
        />
        <RowList
          legend="Outputs"
          section="outputs"
          noun="output"
          layout="qualified"
          rows={draft.outputs}
          head={QUALIFIED_HEAD}
          label={(row) => (row.kind === "qualified" ? row.emit : "")}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() => set("outputs", [...draft.outputs, newOutput()])}
          onRemove={(i) => set("outputs", withoutAt(draft.outputs, i))}
          onMove={(from, to) =>
            set("outputs", movedTo(draft.outputs, from, to))
          }
          render={(row, i) =>
            row.kind !== "qualified" ? null : (
              <QualifiedLine
                fields={ff}
                section="outputs"
                noun="output"
                index={i}
                name={row.emit || `${i + 1}`}
                line={row}
                qualifiers={qualifiers.outputs}
                onChange={(patch) =>
                  set(
                    "outputs",
                    replaceAt(draft.outputs, i, { ...row, ...patch }),
                  )
                }
              />
            )
          }
          description={(row, i) => {
            if (row.kind !== "qualified") return null;
            const setRow = (patch: Partial<typeof row>) =>
              set("outputs", replaceAt(draft.outputs, i, { ...row, ...patch }));
            return (
              <>
                <span className="popup-inline-label" aria-hidden="true">
                  emit:
                </span>
                {text(
                  "outputs",
                  i,
                  "emit",
                  "Output emit name",
                  row.emit,
                  (v) => setRow({ emit: v }),
                  { mono: true, inline: true },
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
                <span className="popup-inline-label" aria-hidden="true">
                  topic:
                </span>
                {text(
                  "outputs",
                  i,
                  "topic",
                  "Output topic",
                  row.topic,
                  (v) => setRow({ topic: v }),
                  { mono: true, inline: true },
                )}
                {text(
                  "outputs",
                  i,
                  "description",
                  "Output description",
                  row.description,
                  (v) => setRow({ description: v }),
                  { inline: true },
                )}
              </>
            );
          }}
        />
        <DirectivesSection
          fields={ff}
          rows={draft.directives}
          choices={choices.directives}
          labels={choices.labels ?? []}
          onChange={(rows) => set("directives", rows)}
        />

        <ScriptSections
          fields={ff}
          script={draft.script}
          stub={draft.stub}
          onScript={(script) => set("script", script)}
          onStub={(stub) => set("stub", stub)}
        />
      </fieldset>
    </div>
  );
}
