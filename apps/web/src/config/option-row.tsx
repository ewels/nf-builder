// One option of a config card (F-601, FI-02, FI-03): its label, its value field and its flags.
import {
  type ConfigContext,
  type ConfigSchema,
  type ConfigSchemaNode,
  type ConfigValue,
  type OptionRow,
  valueText,
} from "@nf-builder/engine";
import { type JSX, type ReactNode, useState } from "react";
import { GlyphIcon } from "../shell/icons";
import { FormRow, type FormRowControl } from "../ui/form-row";
import { IconButton } from "../ui/icon-button";
import type { PendingRow } from "./config-store";
import { ValueField } from "./value-field";

/** A dialog the form asks the editor to open. */
export type DialogRequest =
  | {
      readonly kind: "scope";
      readonly context: ConfigContext;
      readonly inUse: ReadonlySet<string>;
    }
  | {
      readonly kind: "option";
      readonly context: ConfigContext;
      readonly scope: ConfigSchemaNode;
      readonly taken: ReadonlySet<string>;
      /** The pack's pinned names for the scope: suggested first (FI-02). */
      readonly pinned: readonly string[];
    }
  | { readonly kind: "selector"; readonly profile: string | null }
  | { readonly kind: "profile" }
  | { readonly kind: "plugin" }
  | {
      readonly kind: "param";
      readonly context: ConfigContext;
      readonly scope: string;
    };

/** What the form can change. Absent, or `editable` false, the form is read-only. */
export interface EditActions {
  readonly editable: boolean;
  readonly schema: ConfigSchema | null;
  readonly pending: readonly PendingRow[];
  readonly onSet: (
    context: ConfigContext,
    option: readonly string[],
    value: ConfigValue,
  ) => Promise<unknown>;
  readonly onRemove: (
    context: ConfigContext,
    option: readonly string[],
  ) => Promise<unknown>;
  readonly onRemovePlugin: (id: string) => Promise<unknown>;
  readonly onDiscard: (key: string) => void;
  readonly onEditInCode: (range: OptionRow["range"]) => void;
  readonly ask: (request: DialogRequest) => void;
}

/** What every card and row needs from the page. */
export interface ConfigHandlers {
  readonly toggled: readonly string[];
  readonly selected: string | null;
  readonly onSelect: (key: string | null) => void;
  readonly onToggle: (key: string) => void;
  readonly onOpen: (path: string) => void;
  readonly edit?: EditActions;
}

/** The text a row shows for its value: the decoded value as written, else the code, else nothing. */
const rowText = (row: OptionRow): string =>
  row.value !== null ? valueText(row.value) : (row.code ?? "");

/** The selection key of a row that isn't in the file yet: its full option path. */
const unsetKey = (names: readonly string[]): string =>
  `unset:${names.join(".")}`;

export const canEdit = (handlers: ConfigHandlers): boolean =>
  handlers.edit?.editable === true;

function RowShell({
  selectKey,
  label,
  option,
  className,
  handlers,
  note,
  action,
  children,
}: {
  readonly selectKey: string;
  readonly label: string;
  readonly option: string;
  readonly className: string;
  readonly handlers: ConfigHandlers;
  readonly note: ReactNode;
  readonly action: ReactNode;
  readonly children: (control: FormRowControl) => ReactNode;
}): JSX.Element {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the field inside takes focus, which selects the row too
    <li
      className={className}
      data-option={option}
      data-selected={handlers.selected === selectKey}
      onClick={() => handlers.onSelect(selectKey)}
      onFocusCapture={() => handlers.onSelect(selectKey)}
    >
      <FormRow
        label={<code className="config-row-label">{label}</code>}
        help={note}
        action={action}
      >
        {(control) => (
          <div className="config-row-field">{children(control)}</div>
        )}
      </FormRow>
    </li>
  );
}

/** The × of a row: Remove for a set option, Discard for a pending one. */
function RowX({
  label,
  disabled,
  onClick,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}): JSX.Element {
  return (
    <IconButton
      size="sm"
      label={label}
      icon={<GlyphIcon name="close" />}
      disabled={disabled}
      onClick={onClick}
    />
  );
}

export function OptionRowView({
  row,
  context,
  handlers,
}: {
  readonly row: OptionRow;
  readonly context: ConfigContext;
  readonly handlers: ConfigHandlers;
}): JSX.Element {
  const edit = handlers.edit;
  const ok = canEdit(handlers);
  const [setting, setSetting] = useState(false);
  const unknown = row.class === "unknown";
  const asValue = row.value !== null && row.valueKind !== "code";
  const note =
    unknown || row.occurrences > 1 ? (
      <>
        {unknown ? (
          <span className="config-flag">
            <span aria-hidden="true">▲</span> Unknown option
          </span>
        ) : null}
        {row.occurrences > 1
          ? ` Set ${row.occurrences} times; the last one is used.`
          : ""}
      </>
    ) : null;
  const remove =
    edit !== undefined && ok ? (
      <RowX
        label={`Remove ${row.option.join(".")}`}
        onClick={() => void edit.onRemove(context, row.option)}
      />
    ) : undefined;
  return (
    <RowShell
      selectKey={row.key}
      label={row.label}
      option={row.label}
      className="config-row"
      handlers={handlers}
      note={note}
      action={remove}
    >
      {(c) =>
        asValue ? (
          <ValueField
            kind={row.valueKind}
            value={row.value}
            id={c.id}
            labelId={c.labelId}
            describedBy={c.describedBy}
            disabled={!ok}
            onCommit={(v) =>
              edit?.onSet(context, row.option, v) ?? Promise.resolve()
            }
            onClear={() =>
              edit?.onRemove(context, row.option) ?? Promise.resolve()
            }
          />
        ) : setting && edit !== undefined ? (
          <ValueField
            kind={row.valueKind}
            value={null}
            id={c.id}
            labelId={c.labelId}
            describedBy={c.describedBy}
            onCommit={async (v) => {
              await edit.onSet(context, row.option, v);
              setSetting(false);
            }}
            onClear={async () => setSetting(false)}
          />
        ) : (
          <>
            <input
              id={c.id}
              className="config-row-value is-code"
              readOnly
              value={rowText(row)}
              aria-describedby={c.describedBy}
            />
            {edit === undefined ? null : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => edit.onEditInCode(row.range)}
              >
                Edit in code
              </button>
            )}
            {ok && !unknown && row.valueKind !== "code" ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSetting(true)}
              >
                Set a value
              </button>
            ) : null}
          </>
        )
      }
    </RowShell>
  );
}

/** A row picked in Add option or Add parameter, empty until a value is committed. */
export function PendingRowView({
  row,
  handlers,
}: {
  readonly row: PendingRow;
  readonly handlers: ConfigHandlers;
}): JSX.Element {
  const edit = handlers.edit;
  const label =
    row.option.length === 1
      ? (row.option[0] as string)
      : row.option.slice(1).join(".");
  return (
    <RowShell
      selectKey={unsetKey(row.option)}
      label={label}
      option={label}
      className="config-row is-pending"
      handlers={handlers}
      note={null}
      action={
        <RowX
          label={`Discard ${row.option.join(".")}`}
          onClick={() => edit?.onDiscard(row.key)}
        />
      }
    >
      {(c) => (
        <ValueField
          kind={row.valueKind}
          value={null}
          id={c.id}
          labelId={c.labelId}
          disabled={!canEdit(handlers)}
          onCommit={(v) =>
            edit?.onSet(row.context, row.option, v) ?? Promise.resolve()
          }
          onClear={async () => undefined}
        />
      )}
    </RowShell>
  );
}
