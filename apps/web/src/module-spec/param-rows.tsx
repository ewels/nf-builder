// The input, output and topic rows of the meta.yml form (F-604, FI-20): type, description and pattern of each entry; a
// tuple's components are rows of their own. Adding, removing or reordering entries is Update from process or Code.
import type { SpecJson, SpecParam, SpecPointer } from "@nf-builder/engine";
import { type JSX, type ReactNode, useState } from "react";
import { Select } from "../ui/select";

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
  id,
  placeholder,
  className,
}: {
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly onCommit: (value: string) => void;
  readonly multiline?: boolean;
  readonly id?: string;
  readonly placeholder?: string;
  readonly className?: string;
}): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = (): void => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return multiline ? (
    <textarea
      id={id}
      className={className}
      placeholder={placeholder}
      aria-label={label}
      value={shown}
      disabled={disabled}
      rows={Math.min(6, Math.max(1, shown.split("\n").length))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
    />
  ) : (
    <input
      id={id}
      className={className}
      placeholder={placeholder}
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
      <Select
        aria-label={`Type of ${label}`}
        value={type}
        disabled={disabled}
        options={[
          // a missing or placeholder type, or one the list doesn't have, stays selectable as it is
          ...(type === "" || !known
            ? [{ value: type, label: type === "" ? "No type" : type }]
            : []),
          ...SPEC_TYPES.map((t) => ({ value: t, label: t })),
        ]}
        onChange={(next) => onSet(field("type"), next)}
      />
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
  action,
}: {
  readonly title: string;
  readonly section: "input" | "output" | "topics";
  readonly params: readonly SpecParam[];
  readonly disabled: boolean;
  readonly onSet: SetField;
  /** Shown at the right of the card's head. */
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <section
      className="card spec-section"
      aria-label={title}
      data-spec-section={section}
    >
      <div className="spec-card-head">
        <span className="caps">{title}</span>
        {action}
      </div>
      {params.length === 0 ? <p className="muted spec-none">None.</p> : null}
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
