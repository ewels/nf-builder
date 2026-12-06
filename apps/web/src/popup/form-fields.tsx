// What the kinds of Configure form share (F-303, F-316, UX-41): the names of fields, helpers for lists of rows, and
// `useFormFields`, which marks a refused field and focuses the first, and builds text inputs, text areas and value
// fields with their messages. Presentational: no engine knowledge (AR-31).
import {
  type FieldProblem,
  stringHint,
  type ValueMode,
} from "@nf-builder/engine";
import {
  type JSX,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from "react";
import type { FormRowControl } from "../ui/form-row";
import { SuggestField, type Suggestion } from "../ui/suggest-field";
import { ValueModeField } from "../ui/value-mode-field";

/** The `data-field` of a field: `inputs.0.name`, `description`. */
export const fieldName = (
  section: string,
  row: number | null,
  part: string | null,
): string =>
  [section, row, part].filter((p) => p !== null && p !== "").join(".");

export const withoutAt = <T,>(rows: readonly T[], i: number): T[] =>
  rows.filter((_, j) => j !== i);
export const replaceAt = <T,>(rows: readonly T[], i: number, row: T): T[] =>
  rows.map((r, j) => (j === i ? row : r));
/** Focuses the field named `name` (a `data-field`) under `root`; nothing when it isn't there. */
export const focusField = (root: ParentNode | null, name: string): void =>
  root
    ?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`)
    ?.focus();

export interface FormFields {
  readonly root: RefObject<HTMLDivElement | null>;
  /** A unique prefix for the ids a form needs. */
  readonly id: string;
  readonly problems: ReadonlyMap<string, string>;
  /** The props every field shares: its name, its problem and the ids that tie the message to it. */
  field(
    section: string,
    row: number | null,
    part: string | null,
    label: string,
  ): {
    readonly props: {
      readonly "data-field": string;
      readonly "aria-label": string;
      readonly "aria-invalid": true | undefined;
      readonly "aria-describedby": string | undefined;
    };
    readonly message: JSX.Element | null;
  };
  text(
    section: string,
    row: number | null,
    part: string,
    label: string,
    value: string,
    update: (value: string) => void,
    /** The field has no visible label: a column header or a form row names it, and `label` names it for assistive technology. */
    extra?: {
      /** Values to suggest in a list under the field. */
      suggestions?: readonly Suggestion[];
      mono?: boolean;
      id?: string;
      placeholder?: string;
    },
  ): JSX.Element;
  /** A value that can be plain text, a file or an expression (F-318). */
  valued(
    section: string,
    row: number,
    part: string,
    label: string,
    value: { mode: ValueMode; text: string },
    modes: readonly ValueMode[],
    update: (next: { mode: ValueMode; text: string }) => void,
    /** Inside a `FormRow`: the row gives the field its id and shows the message. */
    control?: FormRowControl,
    placeholder?: string,
  ): JSX.Element;
  area(
    section: string,
    label: string,
    value: string,
    update: (value: string) => void,
    mono: boolean,
    rows: number,
    id?: string,
    placeholder?: string,
  ): JSX.Element;
}

export function useFormFields(fields: readonly FieldProblem[]): FormFields {
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const problems = new Map(
    fields.map((p) => [
      fieldName(p.field.section, p.field.row, p.field.part),
      p.message,
    ]),
  );
  // the first problem gets the focus when a refusal arrives
  useEffect(() => {
    const first = fields[0];
    if (first === undefined) return;
    const name = fieldName(
      first.field.section,
      first.field.row,
      first.field.part,
    );
    focusField(root.current, name);
  }, [fields]);

  const field: FormFields["field"] = (section, row, part, label) => {
    const name = fieldName(section, row, part);
    const message = problems.get(name);
    const messageId = `${id}-msg-${name.replaceAll(".", "-")}`;
    return {
      props: {
        "data-field": name,
        "aria-label": label,
        "aria-invalid": message === undefined ? undefined : true,
        "aria-describedby": message === undefined ? undefined : messageId,
      } as const,
      message:
        message === undefined ? null : (
          <span id={messageId} className="popup-problem">
            {message}
          </span>
        ),
    };
  };
  return {
    root,
    id,
    problems,
    field,
    text(section, row, part, label, value, update, extra = {}) {
      const f = field(section, row, part, label);
      if (extra.suggestions)
        return (
          <span className="popup-field">
            <SuggestField
              id={extra.id}
              field={f.props["data-field"]}
              label={label}
              value={value}
              suggestions={extra.suggestions}
              onChange={update}
              placeholder={extra.placeholder}
              mono={extra.mono}
              invalid={f.props["aria-invalid"] === true}
              describedBy={f.props["aria-describedby"]}
            />
            {f.message}
          </span>
        );
      return (
        <span className="popup-field">
          <input
            {...f.props}
            id={extra.id}
            type="text"
            value={value}
            placeholder={extra.placeholder}
            className={extra.mono ? "popup-mono" : undefined}
            spellCheck={false}
            onChange={(event) => update(event.target.value)}
          />
          {f.message}
        </span>
      );
    },
    valued(
      section,
      row,
      part,
      label,
      value,
      modes,
      update,
      control,
      placeholder,
    ) {
      const name = fieldName(section, row, part);
      return (
        <ValueModeField
          label={label}
          field={name}
          value={value.text}
          mode={value.mode}
          modes={modes}
          problem={problems.get(name)}
          control={control}
          placeholder={placeholder}
          hint={value.mode === "expression" ? null : stringHint(value.text)}
          onChange={update}
        />
      );
    },
    area(section, label, value, update, mono, rows, id, placeholder) {
      const f = field(section, null, null, label);
      return (
        <>
          <textarea
            {...f.props}
            id={id}
            rows={rows}
            value={value}
            placeholder={placeholder}
            className={mono ? "popup-mono" : undefined}
            spellCheck={mono ? false : undefined}
            onChange={(event) => update(event.target.value)}
          />
          {f.message}
        </>
      );
    },
  };
}
