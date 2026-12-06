// The fields of a record input or output in the Configure form: `record(id: String, reads: Path)` as a list of rows, each
// a name and a type (inputs) or a name and a value (outputs), with Add field and a × per field. Presentational (AR-31).
import type {
  RecordInputField,
  RecordOutputField,
  ValueMode,
} from "@nf-builder/engine";
import type { JSX, ReactNode } from "react";
import { GlyphIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import type { Suggestion } from "../ui/suggest-field";
import { type FormFields, replaceAt, withoutAt } from "./form-fields";

const OUTPUT_MODES: readonly ValueMode[] = [
  "string",
  "file",
  "files",
  "expression",
];

function RecordFrame({
  head,
  children,
  onAdd,
  addLabel,
  message,
  columns,
}: {
  readonly head?: ReactNode;
  readonly children: ReactNode;
  readonly onAdd: () => void;
  readonly addLabel: string;
  readonly message: ReactNode;
  /** The column headers and the grid class of the field rows. */
  readonly columns: {
    readonly labels: readonly string[];
    readonly grid: string;
  };
}): JSX.Element {
  return (
    <div className="record-block">
      {head ? <div className="record-head">{head}</div> : null}
      <div className={`record-field record-columns ${columns.grid}`}>
        {columns.labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
        <span className="record-tag">record</span>
      </div>
      <div className="record-fields">{children}</div>
      {message}
      <button
        type="button"
        className="btn btn-ghost btn-sm popup-add record-add"
        onClick={onAdd}
      >
        <GlyphIcon name="plus" />
        {addLabel}
      </button>
    </div>
  );
}

export function RecordInputEditor({
  fields: ff,
  row,
  value,
  types,
  onChange,
}: {
  readonly fields: FormFields;
  readonly row: number;
  readonly value: readonly RecordInputField[];
  readonly types: readonly Suggestion[];
  readonly onChange: (fields: readonly RecordInputField[]) => void;
}): JSX.Element {
  return (
    <RecordFrame
      columns={{ labels: ["Field", "Type"], grid: "record-field-in" }}
      addLabel="Add field"
      onAdd={() =>
        onChange([
          ...value,
          {
            origin: null,
            name: "",
            type: "",
            nullable: false,
            description: "",
          },
        ])
      }
      message={ff.field("inputs", row, "fields", "Fields").message}
    >
      {value.map((f, j) => (
        // fields have no identity of their own; the draft is replaced as a whole on every change
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <div key={j} className="record-field record-field-in">
          {ff.text(
            "inputs",
            row,
            `fields.${j}.name`,
            `Field ${j + 1} name`,
            f.name,
            (v) => onChange(replaceAt(value, j, { ...f, name: v })),
            { mono: true, placeholder: j === 0 ? "e.g. id" : "e.g. reads" },
          )}
          {ff.text(
            "inputs",
            row,
            `fields.${j}.type`,
            `Field ${j + 1} type`,
            f.type,
            (v) => onChange(replaceAt(value, j, { ...f, type: v })),
            {
              mono: true,
              suggestions: types,
              placeholder: "Type",
            },
          )}
          <label className="popup-check">
            <input
              type="checkbox"
              checked={f.nullable}
              onChange={(event) =>
                onChange(
                  replaceAt(value, j, { ...f, nullable: event.target.checked }),
                )
              }
            />
            Optional
          </label>
          <IconButton
            label={`Remove field ${f.name || j + 1}`}
            icon={<GlyphIcon name="close" />}
            onClick={() => onChange(withoutAt(value, j))}
          />
          <div className="record-field-description">
            {ff.text(
              "inputs",
              row,
              `fields.${j}.description`,
              `Field ${f.name || j + 1} description`,
              f.description ?? "",
              (v) => onChange(replaceAt(value, j, { ...f, description: v })),
              { placeholder: "Description (optional)" },
            )}
          </div>
        </div>
      ))}
    </RecordFrame>
  );
}

export function RecordOutputEditor({
  fields: ff,
  row,
  value,
  name,
  onChange,
}: {
  readonly fields: FormFields;
  readonly row: number;
  readonly value: readonly RecordOutputField[];
  /** The output's name field. */
  readonly name: ReactNode;
  readonly onChange: (fields: readonly RecordOutputField[]) => void;
}): JSX.Element {
  return (
    <RecordFrame
      columns={{ labels: ["Field", "Value"], grid: "record-field-out" }}
      head={name}
      addLabel="Add field"
      onAdd={() => onChange([...value, { name: "", mode: "file", value: "" }])}
      message={ff.field("outputs", row, "fields", "Fields").message}
    >
      {value.map((f, j) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fields are replaced as a whole on every change
        <div key={j} className="record-field record-field-out">
          {ff.text(
            "outputs",
            row,
            `fields.${j}.name`,
            `Field ${j + 1} name`,
            f.name,
            (v) => onChange(replaceAt(value, j, { ...f, name: v })),
            { mono: true, placeholder: j === 0 ? "e.g. id" : "e.g. report" },
          )}
          {ff.valued(
            "outputs",
            row,
            `fields.${j}.value`,
            `Field ${j + 1} value`,
            { mode: f.mode, text: f.value },
            OUTPUT_MODES,
            (next) =>
              onChange(
                replaceAt(value, j, {
                  ...f,
                  mode: next.mode,
                  value: next.text,
                }),
              ),
          )}
          <IconButton
            label={`Remove field ${f.name || j + 1}`}
            icon={<GlyphIcon name="close" />}
            onClick={() => onChange(withoutAt(value, j))}
          />
        </div>
      ))}
    </RecordFrame>
  );
}
