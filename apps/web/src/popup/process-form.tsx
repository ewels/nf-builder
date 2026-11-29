// The Configure tab of the edit popup for a typed process (F-303, F-316, UX-41, UX-42): name, description, inputs, stage,
// outputs, topics, directives, script and stub, in that order. There is no kind control: node kinds are fixed (ADR 0008).
// Presentational: it edits the draft through `onChange` and knows nothing of the engine (AR-31).
import {
  type FieldProblem,
  type FormChoices,
  retypeOutput,
  type TypedProcessForm,
  type ValueMode,
} from "@nf-builder/engine";
import { type JSX, useEffect, useRef } from "react";
import { DirectivePicker } from "./directive-picker";
import {
  fieldName,
  moved,
  replaceAt,
  useFormFields,
  withoutAt,
} from "./form-fields";
import { RowList } from "./row-list";

type Draft = TypedProcessForm;
export type DraftChange = (draft: Draft) => Draft;
type RowSection = "inputs" | "stage" | "outputs" | "topics" | "directives";

const OUTPUT_MODES: readonly ValueMode[] = [
  "file",
  "files",
  "string",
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
  const { root, id, text, valued, area } = useFormFields(fields);
  const typesId = `${id}-types`;
  const stageId = `${id}-stage`;
  // a directive just added from the list gets the focus on its value
  const focusNext = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a row has been added
  useEffect(() => {
    const name = focusNext.current;
    focusNext.current = null;
    if (name !== null)
      root.current
        ?.querySelector<HTMLElement>(`[data-field="${name}"]`)
        ?.focus();
  }, [draft.directives.length]);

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
      <datalist id={typesId}>
        {choices.types.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id={stageId}>
        {choices.stage.map((s) => (
          <option key={s.name} value={s.name}>
            {s.hint}
          </option>
        ))}
      </datalist>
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
            row.kind === "named" ? row.name || `${i + 1}` : `${i + 1}`
          }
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
          onMove={(i, by) => set("inputs", moved(draft.inputs, i, by))}
          render={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                {text("inputs", i, "name", "Input name", row.name, (v) =>
                  setRow("inputs", i, { ...row, name: v }),
                )}
                {text(
                  "inputs",
                  i,
                  "type",
                  "Input type",
                  row.type,
                  (v) => setRow("inputs", i, { ...row, type: v }),
                  { list: typesId },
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
                  Nullable
                </label>
                {text(
                  "inputs",
                  i,
                  "description",
                  "Input description",
                  row.description,
                  (v) => setRow("inputs", i, { ...row, description: v }),
                )}
              </>
            )
          }
        />
        <RowList
          legend="Stage"
          noun="stage entry"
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
                { list: stageId },
              )}
              {text(
                "stage",
                i,
                "args",
                "Stage arguments",
                row.args,
                (v) => setRow("stage", i, { ...row, args: v }),
                { mono: true },
              )}
            </>
          )}
        />
        <RowList
          legend="Outputs"
          noun="output"
          rows={draft.outputs}
          label={(row, i) => row.name || `${i + 1}`}
          code={() => null}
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
          onMove={(i, by) => set("outputs", moved(draft.outputs, i, by))}
          render={(row, i) => (
            <>
              {text("outputs", i, "name", "Output name", row.name, (v) =>
                setRow("outputs", i, { ...row, name: v }),
              )}
              {text(
                "outputs",
                i,
                "type",
                "Output type",
                row.type,
                (v) => setRow("outputs", i, { ...row, type: v }),
                { list: typesId },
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
                "description",
                "Output description",
                row.description,
                (v) => setRow("outputs", i, { ...row, description: v }),
              )}
            </>
          )}
        />
        <RowList
          legend="Topics"
          noun="topic"
          rows={draft.topics}
          label={(row, i) =>
            row.kind === "emit" ? row.topic || `${i + 1}` : `${i + 1}`
          }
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
                {text("topics", i, "topic", "Topic name", row.topic, (v) =>
                  setRow("topics", i, { ...row, topic: v }),
                )}
              </>
            )
          }
        />
        <RowList
          legend="Directives"
          noun="directive"
          rows={draft.directives}
          label={(row, i) => (row.kind === "named" ? row.name : `${i + 1}`)}
          code={(row) => (row.kind === "code" ? row.text : null)}
          onAdd={() => {
            const first = document.getElementById(`${id}-picker`);
            first?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
          }}
          addLabel="Choose a directive"
          onRemove={(i) => set("directives", withoutAt(draft.directives, i))}
          render={(row, i) =>
            row.kind !== "named" ? null : (
              <>
                <span className="popup-directive-name">
                  <code>{row.name}</code>
                  {row.deprecated ? (
                    <span className="popup-badge">Deprecated</span>
                  ) : null}
                </span>
                {valued(
                  "directives",
                  i,
                  "args",
                  `Value of ${row.name}`,
                  { mode: row.mode, text: row.args },
                  STRING_MODES,
                  (next) =>
                    setRow("directives", i, {
                      ...row,
                      mode: next.mode as "string" | "expression",
                      args: next.text,
                    }),
                )}
              </>
            )
          }
        >
          <div id={`${id}-picker`}>
            <DirectivePicker
              choices={choices.directives}
              onPick={(choice) => {
                focusNext.current = fieldName(
                  "directives",
                  draft.directives.length,
                  "args",
                );
                append("directives", {
                  origin: null,
                  kind: "named",
                  name: choice.name,
                  mode: choice.mode,
                  args: choice.defaultArgs,
                  deprecated: false,
                  known: true,
                });
              }}
            />
          </div>
        </RowList>
      </div>

      <fieldset className="popup-section" disabled={disabled}>
        <legend>Script</legend>
        <p className="popup-note">{`The ${draft.script.label}: section`}</p>
        {area(
          "script",
          "Script",
          draft.script.text,
          (v) => set("script", { ...draft.script, text: v }),
          true,
          8,
        )}
      </fieldset>
      <fieldset className="popup-section" disabled={disabled}>
        <legend>Stub</legend>
        {draft.stub === null ? (
          <button
            type="button"
            className="popup-add"
            onClick={() => set("stub", "")}
          >
            Add stub
          </button>
        ) : (
          <>
            {area("stub", "Stub", draft.stub, (v) => set("stub", v), true, 4)}
            <button
              type="button"
              className="popup-add"
              onClick={() => set("stub", null)}
            >
              Remove stub
            </button>
          </>
        )}
      </fieldset>
    </div>
  );
}
