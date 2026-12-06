// The parts of a process's Configure form that typed and legacy processes share (F-303, F-306, UX-41): the directives list
// with its searchable picker, and the script and stub text areas. Presentational: no engine knowledge (AR-31).
import {
  type DirectiveChoice,
  type DirectiveRow,
  stringHint,
  type ValueMode,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { GlyphIcon } from "../shell/icons";
import { Combobox } from "../ui/combobox";
import { FormRow } from "../ui/form-row";
import { IconButton } from "../ui/icon-button";
import { ValueModeField } from "../ui/value-mode-field";
import { DirectivePicker } from "./directive-picker";
import {
  type FormFields,
  fieldName,
  replaceAt,
  withoutAt,
} from "./form-fields";
import { SectionHead } from "./section-head";

const KEPT_ROW_NOTE = "Kept as written. Edit it in the Code tab.";
const STRING_MODES: readonly ValueMode[] = ["string", "expression"];

export function DirectivesSection({
  fields,
  rows,
  choices,
  labels,
  onChange,
}: {
  readonly fields: FormFields;
  readonly rows: readonly DirectiveRow[];
  readonly choices: readonly DirectiveChoice[];
  /** The labels the project already uses, offered for a `label` directive. */
  readonly labels: readonly string[];
  readonly onChange: (rows: readonly DirectiveRow[]) => void;
}): JSX.Element {
  const { root, problems } = fields;
  const headId = useId();
  const [picking, setPicking] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  // a directive just added from the picker gets the focus on its value
  const focusNext = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a row has been added
  useEffect(() => {
    const name = focusNext.current;
    focusNext.current = null;
    if (name !== null)
      root.current
        ?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`)
        ?.focus();
  }, [rows.length]);
  return (
    <section className="popup-section" aria-labelledby={headId}>
      <SectionHead
        id={headId}
        title="Directives"
        addLabel="Add directive"
        addRef={addRef}
        onAdd={() => setPicking((on) => !on)}
      />
      {picking ? (
        <DirectivePicker
          choices={choices}
          onPick={(choice) => {
            focusNext.current = fieldName("directives", rows.length, "args");
            setPicking(false);
            onChange([
              ...rows,
              {
                origin: null,
                kind: "named",
                name: choice.name,
                mode: choice.mode,
                args: choice.defaultArgs,
                deprecated: false,
                known: true,
              },
            ]);
          }}
          onClose={() => {
            setPicking(false);
            addRef.current?.focus();
          }}
        />
      ) : null}
      <ul className="popup-rows">
        {rows.map((row, i) => {
          if (row.kind !== "named")
            return (
              // rows have no stable identity of their own; the draft is replaced as a whole on every change
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <li key={i} className="popup-row decl-row" data-kept="true">
                <div className="popup-kept decl-kept">
                  <code>{row.text}</code>
                  <span className="popup-note">{KEPT_ROW_NOTE}</span>
                </div>
              </li>
            );
          const field = fieldName("directives", i, "args");
          const set = (next: { mode: ValueMode; text: string }) =>
            onChange(
              replaceAt(rows, i, {
                ...row,
                mode: next.mode as "string" | "expression",
                args: next.text,
              }),
            );
          return (
            // see above
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={i} className="popup-row" data-kept="false">
              <FormRow
                label={
                  <>
                    <code>{row.name}</code>
                    {row.deprecated ? (
                      <span className="popup-badge">Deprecated</span>
                    ) : null}
                  </>
                }
                error={problems.get(field) ?? null}
                action={
                  <IconButton
                    label={`Remove ${row.name}`}
                    tooltip={`Remove directive ${row.name}`}
                    icon={<GlyphIcon name="close" />}
                    onClick={() => onChange(withoutAt(rows, i))}
                  />
                }
              >
                {(c) =>
                  row.name === "label" ? (
                    <LabelField
                      id={c.id}
                      field={field}
                      value={row.args}
                      labels={labels}
                      onChange={(text) => set({ mode: "string", text })}
                    />
                  ) : (
                    <ValueModeField
                      label={`Value of ${row.name}`}
                      field={field}
                      value={row.args}
                      mode={row.mode}
                      modes={STRING_MODES}
                      hint={
                        row.mode === "expression" ? null : stringHint(row.args)
                      }
                      control={c}
                      onChange={set}
                    />
                  )
                }
              </FormRow>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The value of a `label` directive: free text with the project's labels suggested (the artboard's select). */
function LabelField({
  id,
  field,
  value,
  labels,
  onChange,
}: {
  readonly id: string;
  readonly field: string;
  readonly value: string;
  readonly labels: readonly string[];
  readonly onChange: (text: string) => void;
}): JSX.Element {
  const words = value.toLowerCase();
  const options = [...new Set([...labels, ...(value === "" ? [] : [value])])]
    .filter((l) => l.toLowerCase().includes(words))
    .map((l) => ({ value: l, label: l }));
  return (
    <Combobox
      id={id}
      field={field}
      aria-label="Value of label"
      listLabel="Labels"
      inputValue={value}
      onInputChange={onChange}
      options={options}
      onPick={(o) => onChange(o.value)}
      emptyText={null}
      countText={(n) => (n === 1 ? "1 label" : `${n} labels`)}
    />
  );
}

export function ScriptSections({
  fields,
  script,
  stub,
  onScript,
  onStub,
}: {
  readonly fields: FormFields;
  readonly script: {
    readonly label: "script" | "exec" | "shell";
    readonly text: string;
  };
  readonly stub: string | null;
  readonly onScript: (script: {
    readonly label: "script" | "exec" | "shell";
    readonly text: string;
  }) => void;
  readonly onStub: (stub: string | null) => void;
}): JSX.Element {
  const { area } = fields;
  const scriptId = useId();
  const stubId = useId();
  return (
    <>
      <section className="popup-section" aria-labelledby={scriptId}>
        <SectionHead id={scriptId} title="Script" />
        <p className="popup-note">{`The ${script.label}: section`}</p>
        {area(
          "script",
          "Script",
          script.text,
          (v) => onScript({ ...script, text: v }),
          true,
          8,
        )}
      </section>
      <section className="popup-section" aria-labelledby={stubId}>
        <SectionHead
          id={stubId}
          title="Stub"
          addLabel="Add stub"
          onAdd={stub === null ? () => onStub("") : undefined}
        />
        {stub === null ? null : (
          <div className="popup-stub">
            {area("stub", "Stub", stub, (v) => onStub(v), true, 4)}
            <IconButton
              label="Remove stub"
              icon={<GlyphIcon name="close" />}
              onClick={() => onStub(null)}
            />
          </div>
        )}
      </section>
    </>
  );
}
