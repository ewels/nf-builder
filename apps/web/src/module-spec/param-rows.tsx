// The input, output and topic rows of the meta.yml form (F-604, FI-20): type, description and pattern of each entry; a
// tuple's components are rows of their own. Adding, removing or reordering entries is Update from process or Code.
import type { SpecJson, SpecParam, SpecPointer } from "@nf-builder/engine";
import { type JSX, useState } from "react";

/** The v1 schema's type enum (module/v1/schema.json). */
export const SPEC_TYPES = [
  "boolean",
  "float",
  "integer",
  "string",
  "list",
  "map",
  "file",
  "directory",
  "channel",
  "value",
  "record",
] as const;

export type SetField = (
  field: SpecPointer,
  value: SpecJson | undefined,
) => void;

/** A text field that sends its value when it loses focus or Enter is pressed, and only if it changed. */
export function CommitInput({
  value,
  label,
  disabled,
  onCommit,
  multiline = false,
}: {
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly onCommit: (value: string) => void;
  readonly multiline?: boolean;
}): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = (): void => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return multiline ? (
    <textarea
      aria-label={label}
      value={shown}
      disabled={disabled}
      rows={Math.min(6, Math.max(1, shown.split("\n").length))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
    />
  ) : (
    <input
      type="text"
      aria-label={label}
      value={shown}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

const isPlaceholder = (v: string | null): boolean =>
  v === null || v.startsWith("TODO: Add");

function Entry({
  param,
  label,
  disabled,
  onSet,
}: {
  readonly param: SpecParam;
  readonly label: string;
  readonly disabled: boolean;
  readonly onSet: SetField;
}): JSX.Element {
  const type = param.type ?? "";
  const known = (SPEC_TYPES as readonly string[]).includes(type);
  const field = (name: string): SpecPointer => [...param.pointer, name];
  return (
    <li className="spec-param" data-spec-param={label}>
      <span className="spec-param-name">{param.name ?? "(unnamed)"}</span>
      <select
        aria-label={`Type of ${label}`}
        value={type}
        disabled={disabled}
        onChange={(e) => onSet(field("type"), e.target.value)}
      >
        {type === "" || (!known && isPlaceholder(type)) ? (
          <option value={type}>{type === "" ? "No type" : type}</option>
        ) : null}
        {!known && !isPlaceholder(type) ? (
          <option value={type}>{type}</option>
        ) : null}
        {SPEC_TYPES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <CommitInput
        label={`Description of ${label}`}
        value={
          isPlaceholder(param.description)
            ? (param.description ?? "")
            : (param.description ?? "")
        }
        disabled={disabled}
        onCommit={(v) => onSet(field("description"), v)}
      />
      <CommitInput
        label={`Pattern of ${label}`}
        value={param.pattern ?? ""}
        disabled={disabled}
        onCommit={(v) => onSet(field("pattern"), v === "" ? undefined : v)}
      />
    </li>
  );
}

/** One section: its entries, tuples as nested lists. */
export function ParamRows({
  title,
  section,
  params,
  disabled,
  onSet,
}: {
  readonly title: string;
  readonly section: "input" | "output" | "topics";
  readonly params: readonly SpecParam[];
  readonly disabled: boolean;
  readonly onSet: SetField;
}): JSX.Element {
  return (
    <section
      className="spec-section"
      aria-label={title}
      data-spec-section={section}
    >
      <h3>{title}</h3>
      {params.length === 0 ? <p className="muted">None.</p> : null}
      <ol>
        {params.map((p, i) =>
          p.components === null ? (
            <Entry
              key={p.pointer.join(".")}
              param={p}
              label={`${section} ${i + 1}${p.name ? ` ${p.name}` : ""}`}
              disabled={disabled}
              onSet={onSet}
            />
          ) : (
            <li key={p.pointer.join(".")} className="spec-tuple">
              <span className="spec-param-name">{`Tuple ${i + 1}`}</span>
              <ol>
                {p.components.map((c, j) => (
                  <Entry
                    key={c.pointer.join(".")}
                    param={c}
                    label={`${section} ${i + 1}.${j + 1}${c.name ? ` ${c.name}` : ""}`}
                    disabled={disabled}
                    onSet={onSet}
                  />
                ))}
              </ol>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
