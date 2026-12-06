// The editor of one schema param (F-602, FI-10): every field the builder knows. Each field commits as one `UpdateSchema`
// through `ctx.onApply`; an entry the form can't edit (a type list, a `$ref`) is shown read-only and left as written.
import type {
  SamplesheetColumn,
  SchemaFormat,
  SchemaParamRow,
  SchemaType,
} from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { Select } from "../ui/select";
import { CommitField } from "./commit-field";
import type { SchemaCtx } from "./schema-ctx";
import {
  defaultText,
  enumText,
  parseDefault,
  parseEnum,
} from "./schema-fields";
import { allRows, removeRow, updateRow } from "./schema-ops";

const TYPES: readonly SchemaType[] = [
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
];
const FORMATS: readonly (readonly [SchemaFormat, string])[] = [
  ["", "None"],
  ["file-path", "File path"],
  ["directory-path", "Directory path"],
  ["path", "Path"],
  ["file-path-pattern", "File path pattern"],
];

export function SchemaParamEditor({
  row,
  ctx,
}: {
  readonly row: SchemaParamRow;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const off = !ctx.editable || !row.editable;
  const change = (patch: Partial<SamplesheetColumn>, label: string): void =>
    ctx.onApply(updateRow(ctx.form, row.name, patch), label);
  const focusOn = (field: string): boolean =>
    ctx.focus?.name === row.name && ctx.focus.field === field;
  const hasList = row.type === "object" || row.type === "array";
  const rows = ctx.mode === "rows";
  const column = row as Partial<SamplesheetColumn>;
  const flagsId = useId();
  const sheet = rows ? undefined : ctx.samplesheets[row.name];
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the column; the group role names the editor
    <div
      className="schema-editor-fields"
      role="group"
      aria-label={`Edit ${row.name}`}
    >
      {row.editable ? null : (
        <p className="schema-banner" role="note">
          This entry uses schema features the form can't edit, such as a type
          list or a $ref. Edit it in Code.
        </p>
      )}
      <CommitField
        label="Name"
        value={row.name}
        disabled={off}
        check={(draft) =>
          draft.trim() === ""
            ? "A parameter needs a name."
            : allRows(ctx.form).some(
                  (r) => r.name === draft.trim() && r.name !== row.name,
                )
              ? `${draft.trim()} is already in the schema.`
              : null
        }
        onCommit={(draft) =>
          change(
            { name: draft.trim() },
            `Renamed ${row.name} to ${draft.trim()}`,
          )
        }
      />
      <FormRow label="Type">
        {(c) => (
          <Select
            id={c.id}
            aria-labelledby={c.labelId}
            value={row.type}
            options={TYPES.map((t) => ({ value: t, label: t }))}
            disabled={off}
            onChange={(type: SchemaType) => {
              const fitDefault = parseDefault(type, defaultText(row));
              const fitEnum = parseEnum(type, enumText(row));
              change(
                {
                  type,
                  default:
                    fitDefault.ok && !hasListType(type)
                      ? fitDefault.value
                      : null,
                  enum: fitEnum.ok && !hasListType(type) ? fitEnum.value : null,
                  format: type === "string" ? row.format : "",
                },
                `Changed ${row.name} to ${type}`,
              );
            }}
          />
        )}
      </FormRow>
      <FormRow label="Format">
        {(c) => (
          <Select
            id={c.id}
            aria-labelledby={c.labelId}
            value={row.format}
            options={FORMATS.map(([value, label]) => ({ value, label }))}
            disabled={off || row.type !== "string"}
            onChange={(format: SchemaFormat) =>
              change({ format }, `Changed the format of ${row.name}`)
            }
          />
        )}
      </FormRow>
      {row.type === "boolean" ? (
        <FormRow label="Default">
          {(c) => (
            <Select
              id={c.id}
              aria-labelledby={c.labelId}
              value={row.default === null ? "" : String(row.default)}
              options={[
                { value: "", label: "No default" },
                { value: "true", label: "true" },
                { value: "false", label: "false" },
              ]}
              disabled={off}
              onChange={(next) =>
                change(
                  { default: next === "" ? null : next === "true" },
                  `Changed the default of ${row.name}`,
                )
              }
            />
          )}
        </FormRow>
      ) : (
        <CommitField
          label="Default"
          value={defaultText(row)}
          disabled={off || hasList}
          hint={
            hasList
              ? "The form doesn't set object or array defaults."
              : undefined
          }
          check={(draft) => {
            const parsed = parseDefault(row.type, draft);
            return parsed.ok ? null : parsed.message;
          }}
          onCommit={(draft) => {
            const parsed = parseDefault(row.type, draft);
            if (parsed.ok)
              change(
                { default: parsed.value },
                `Changed the default of ${row.name}`,
              );
          }}
        />
      )}
      <CommitField
        label="Description"
        value={row.description}
        disabled={off}
        focus={focusOn("description")}
        onFocused={ctx.onFocused}
        onCommit={(draft) =>
          change({ description: draft }, `Described ${row.name}`)
        }
      />
      {rows ? (
        <CommitField
          label="Error message"
          value={column.errorMessage ?? ""}
          disabled={off}
          onCommit={(draft) =>
            change(
              { errorMessage: draft },
              `Changed the error message of ${row.name}`,
            )
          }
        />
      ) : (
        <CommitField
          label="Help text"
          value={row.helpText}
          multiline
          disabled={off}
          onCommit={(draft) =>
            change({ helpText: draft }, `Changed the help text of ${row.name}`)
          }
        />
      )}
      <CommitField
        label="Allowed values"
        value={enumText(row)}
        multiline
        disabled={off || hasList || row.type === "boolean"}
        hint="One per line. Leave empty to allow any value."
        check={(draft) => {
          const parsed = parseEnum(row.type, draft);
          return parsed.ok ? null : parsed.message;
        }}
        onCommit={(draft) => {
          const parsed = parseEnum(row.type, draft);
          if (parsed.ok)
            change(
              { enum: parsed.value },
              `Changed the allowed values of ${row.name}`,
            );
        }}
      />
      <CommitField
        label="Pattern"
        value={row.pattern}
        mono
        disabled={off || row.type !== "string"}
        hint="A JSON Schema 2020-12 regular expression."
        onCommit={(draft) =>
          change({ pattern: draft }, `Changed the pattern of ${row.name}`)
        }
      />
      {sheet === undefined ? null : (
        <FormRow
          label="Schema"
          action={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => ctx.onOpenSheet(sheet)}
            >
              Edit samplesheet
            </button>
          }
        >
          {(c) => (
            <input
              id={c.id}
              className="mono input-readonly"
              type="text"
              readOnly
              value={sheet}
            />
          )}
        </FormRow>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the form row; the group role names the flags */}
      <div className="form-row" role="group" aria-labelledby={flagsId}>
        <span id={flagsId} className="label">
          Flags
        </span>
        <div className="schema-checks">
          <label>
            <input
              type="checkbox"
              checked={row.required}
              disabled={off}
              onChange={(e) =>
                change(
                  { required: e.target.checked },
                  `${e.target.checked ? "Required" : "Made optional"}: ${row.name}`,
                )
              }
            />
            Required
          </label>
          {rows ? (
            <label>
              <input
                type="checkbox"
                checked={column.exists === true}
                disabled={off}
                onChange={(e) =>
                  change(
                    { exists: e.target.checked },
                    `${e.target.checked ? "Required a file for" : "Dropped the file check of"} ${row.name}`,
                  )
                }
              />
              File must exist
            </label>
          ) : (
            <label>
              <input
                type="checkbox"
                checked={row.hidden}
                disabled={off}
                onChange={(e) =>
                  change(
                    { hidden: e.target.checked },
                    `${e.target.checked ? "Hid" : "Showed"} ${row.name}`,
                  )
                }
              />
              Hidden
            </label>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm schema-remove"
            disabled={!ctx.editable}
            onClick={() =>
              ctx.onApply(removeRow(ctx.form, row.name), `Removed ${row.name}`)
            }
          >
            Remove {row.name}
          </button>
        </div>
      </div>
    </div>
  );
}

const hasListType = (type: SchemaType): boolean =>
  type === "object" || type === "array";
