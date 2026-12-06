// The Configure tab of the edit popup for a typed process (F-303, F-316, UX-41, UX-42): name, description, inputs, stage,
// outputs, topics, directives, script and stub, in that order. There is no kind control: node kinds are fixed (ADR 0008).
// Presentational: it edits the draft through `onChange` and knows nothing of the engine (AR-31).
import {
  type FieldProblem,
  type FormChoices,
  keptOutput,
  retypeOutput,
  type TypedProcessForm,
  type ValueMode,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { FormRow } from "../ui/form-row";
import { replaceAt, useFormFields, withoutAt } from "./form-fields";
import { DirectivesSection, ScriptSections } from "./process-sections";
import { RecordInputEditor, RecordOutputEditor } from "./record-fields";
import { RowList } from "./row-list";

type Draft = TypedProcessForm;
export type DraftChange = (draft: Draft) => Draft;
type RowSection = "inputs" | "stage" | "outputs" | "topics";

const OUTPUT_MODES: readonly ValueMode[] = [
  "string",
  "file",
  "files",
  "expression",
];
const STRING_MODES: readonly ValueMode[] = ["string", "expression"];

export function ProcessForm({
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
  const { root, text, valued, area } = ff;
  const typesId = choices.types.map((t) => ({ value: t }));
  const stageId = choices.stage.map((s) => ({ value: s.name, hint: s.hint }));

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    onChange((d) => ({ ...d, [key]: value }));
  /** Replaces row `i` of a section of the draft. */
  const setRow = <K extends RowSection>(
    key: K,
    i: number,
    row: Draft[K][number],
  ) =>
    set(
      key,
      replaceAt(draft[key] as readonly Draft[K][number][], i, row) as Draft[K],
    );
  /** Adds a row at the end of a section of the draft. */
  const append = <K extends RowSection>(key: K, row: Draft[K][number]) =>
    onChange((d) => ({
      ...d,
      [key]: [...(d[key] as readonly Draft[K][number][]), row],
    }));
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
                { mono: true, id: c.id, placeholder: "MY_PROCESS" },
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
                1,
                c.id,
                "What does this process do?",
              )
            }
          </FormRow>
        </section>

        <RowList
          legend="Inputs"
          section="inputs"
          noun="input"
          rows={draft.inputs}
          head={
            draft.inputs.some((r) => r.kind === "named")
              ? ["Name", "Type"]
              : undefined
          }
          label={(row) => (row.kind === "named" ? row.name : "")}
          extraAdd={{
            label: "Add record",
            onAdd: () =>
              append("inputs", {
                origin: null,
                kind: "record",
                fields: [{ name: "", type: "", nullable: false }],
                description: "",
              }),
          }}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            append("inputs", {
              origin: null,
              kind: "named",
              name: "",
              type: "",
              nullable: false,
              description: "",
            })
          }
          onRemove={(i) => set("inputs", withoutAt(draft.inputs, i))}
          onMove={(next) => set("inputs", next)}
          render={(row, i) =>
            row.kind === "record" ? (
              <RecordInputEditor
                fields={ff}
                row={i}
                value={row.fields}
                types={typesId}
                onChange={(fields) => setRow("inputs", i, { ...row, fields })}
              />
            ) : row.kind !== "named" ? null : (
              <>
                {text(
                  "inputs",
                  i,
                  "name",
                  "Input name",
                  row.name,
                  (v) => setRow("inputs", i, { ...row, name: v }),
                  { mono: true, placeholder: "e.g. reads" },
                )}
                {text(
                  "inputs",
                  i,
                  "type",
                  "Input type",
                  row.type,
                  (v) => setRow("inputs", i, { ...row, type: v }),
                  {
                    suggestions: typesId,
                    mono: true,
                    placeholder: "Type",
                  },
                )}
              </>
            )
          }
          description={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                {text(
                  "inputs",
                  i,
                  "description",
                  "Input description",
                  row.description,
                  (v) => setRow("inputs", i, { ...row, description: v }),
                  { placeholder: "Description (optional)" },
                )}
                <label className="popup-check">
                  <input
                    type="checkbox"
                    checked={row.nullable}
                    onChange={(event) =>
                      setRow("inputs", i, {
                        ...row,
                        nullable: event.target.checked,
                      })
                    }
                  />
                  Optional
                </label>
              </>
            )
          }
        />
        <RowList
          legend="Stage"
          section="stage"
          noun="stage entry"
          layout="keyed"
          rows={draft.stage}
          label={(row) => row.directive}
          code={() => null}
          onAdd={() =>
            append("stage", {
              origin: null,
              directive: choices.stage[0]?.name ?? "env",
              args: "",
            })
          }
          onRemove={(i) => set("stage", withoutAt(draft.stage, i))}
          render={(row, i) => (
            <>
              {text(
                "stage",
                i,
                "directive",
                "Stage directive",
                row.directive,
                (v) => setRow("stage", i, { ...row, directive: v }),
                { suggestions: stageId, mono: true, placeholder: "stageAs" },
              )}
              {text(
                "stage",
                i,
                "args",
                "Stage arguments",
                row.args,
                (v) => setRow("stage", i, { ...row, args: v }),
                { mono: true, placeholder: "arguments" },
              )}
            </>
          )}
        />
        <RowList
          legend="Outputs"
          section="outputs"
          noun="output"
          layout="output"
          head={
            draft.outputs.some((r) => !r.fields && keptOutput(r) === null)
              ? ["Name", "Value", "Type"]
              : undefined
          }
          rows={draft.outputs}
          label={(row) => row.name}
          code={keptOutput}
          extraAdd={{
            label: "Add record",
            onAdd: () =>
              append("outputs", {
                origin: null,
                name: "",
                type: "",
                mode: "expression",
                value: "",
                description: "",
                fields: [{ name: "", mode: "file", value: "" }],
              }),
          }}
          onAdd={() =>
            append("outputs", {
              origin: null,
              name: "",
              type: "",
              mode: "file",
              value: "",
              description: "",
            })
          }
          onRemove={(i) => set("outputs", withoutAt(draft.outputs, i))}
          onMove={(next) => set("outputs", next)}
          render={(row, i) =>
            row.fields ? (
              <RecordOutputEditor
                fields={ff}
                row={i}
                value={row.fields}
                name={text(
                  "outputs",
                  i,
                  "name",
                  "Output name",
                  row.name,
                  (v) => setRow("outputs", i, { ...row, name: v }),
                  { mono: true, placeholder: "name (optional)" },
                )}
                onChange={(fields) => setRow("outputs", i, { ...row, fields })}
              />
            ) : (
              <>
                {text(
                  "outputs",
                  i,
                  "name",
                  "Output name",
                  row.name,
                  (v) => setRow("outputs", i, { ...row, name: v }),
                  { mono: true, placeholder: "name" },
                )}
                {valued(
                  "outputs",
                  i,
                  "value",
                  "Output value",
                  { mode: row.mode, text: row.value },
                  OUTPUT_MODES,
                  (next) =>
                    setRow("outputs", i, {
                      ...row,
                      mode: next.mode,
                      value: next.text,
                      type: retypeOutput(row.type, row.mode, next.mode),
                    }),
                )}
                {text(
                  "outputs",
                  i,
                  "type",
                  "Output type",
                  row.type,
                  (v) => setRow("outputs", i, { ...row, type: v }),
                  { suggestions: typesId, mono: true, placeholder: "Type" },
                )}
              </>
            )
          }
        />
        <RowList
          legend="Topics"
          section="topics"
          noun="topic"
          layout="keyed"
          rows={draft.topics}
          label={(row) => (row.kind === "emit" ? row.topic : "")}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() =>
            append("topics", {
              origin: null,
              kind: "emit",
              mode: "string",
              value: "",
              topic: "",
            })
          }
          onRemove={(i) => set("topics", withoutAt(draft.topics, i))}
          render={(row, i) =>
            row.kind !== "emit" ? null : (
              <>
                {text(
                  "topics",
                  i,
                  "topic",
                  "Topic name",
                  row.topic,
                  (v) => setRow("topics", i, { ...row, topic: v }),
                  { mono: true, placeholder: "e.g. versions" },
                )}
                {valued(
                  "topics",
                  i,
                  "value",
                  "Topic value",
                  { mode: row.mode, text: row.value },
                  STRING_MODES,
                  (next) =>
                    setRow("topics", i, {
                      ...row,
                      mode: next.mode as "string" | "expression",
                      value: next.text,
                    }),
                )}
              </>
            )
          }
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
