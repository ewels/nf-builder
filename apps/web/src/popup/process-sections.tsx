// The parts of a process's Configure form that typed and legacy processes share (F-303, F-306, UX-41): the directives list
// with its searchable picker, and the script and stub text areas. Presentational: no engine knowledge (AR-31).
import type {
  DirectiveChoice,
  DirectiveRow,
  ValueMode,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef } from "react";
import { GlyphIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { DirectivePicker } from "./directive-picker";
import {
  type FormFields,
  fieldName,
  replaceAt,
  withoutAt,
} from "./form-fields";
import { RowList } from "./row-list";
import { SectionHead } from "./section-head";

const STRING_MODES: readonly ValueMode[] = ["string", "expression"];

export function DirectivesSection({
  fields,
  rows,
  choices,
  onChange,
}: {
  readonly fields: FormFields;
  readonly rows: readonly DirectiveRow[];
  readonly choices: readonly DirectiveChoice[];
  readonly onChange: (rows: readonly DirectiveRow[]) => void;
}): JSX.Element {
  const { root, id, valued } = fields;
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
  }, [rows.length]);
  return (
    <RowList
      legend="Directives"
      section="directives"
      noun="directive"
      layout="keyed"
      rows={rows}
      label={(row, i) => (row.kind === "named" ? row.name : "")}
      code={(row) => (row.kind === "code" ? row.text : null)}
      onAdd={() => {
        const first = document.getElementById(`${id}-picker`);
        first?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
      }}
      addLabel="Choose a directive"
      onRemove={(i) => onChange(withoutAt(rows, i))}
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
                onChange(
                  replaceAt(rows, i, {
                    ...row,
                    mode: next.mode as "string" | "expression",
                    args: next.text,
                  }),
                ),
            )}
          </>
        )
      }
    >
      <div id={`${id}-picker`}>
        <DirectivePicker
          choices={choices}
          onPick={(choice) => {
            focusNext.current = fieldName("directives", rows.length, "args");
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
        />
      </div>
    </RowList>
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
