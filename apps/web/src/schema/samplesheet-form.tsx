// The Samplesheets page's forms (F-721, FI-13): the page with none, Add samplesheet, a linked file that isn't in the
// project and one outside it. Presentational: the commands come from the page (AR-31).
import type {
  ApplyOutcome,
  SamplesheetParamView,
  SamplesheetRow,
  SamplesheetsView,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { PAGE_PATHS } from "../shell/page-files";
import { MissingActions } from "../shell/page-frame";
import { FormRow } from "../ui/form-row";
import { Select } from "../ui/select";
import { freshSheetPath } from "./samplesheets-store";

type Columns = "record" | "blank";

/** Whether a file can be linked to the param now. */
export const isFree = (p: SamplesheetParamView): boolean =>
  p.linked === null && !p.badEntry;

/** Why a param can't be picked, as Select option fields; `own` is the one already linked to this file. */
export const notPickable = (
  p: SamplesheetParamView,
  own?: string,
): { disabled?: true; description?: string } =>
  p.badEntry
    ? {
        disabled: true,
        description: `Its entry in ${PAGE_PATHS.params} isn't an object`,
      }
    : p.linked === null || p.name === own
      ? {}
      : { disabled: true, description: `Uses ${p.linked}` };

/** The param a new link starts on: the first free one with a record, else the first free one. */
export const firstFreeParam = (
  params: readonly SamplesheetParamView[],
): string => {
  const free = params.filter(isFree);
  return (free.find((p) => p.record !== null) ?? free[0])?.name ?? "";
};

/** Why no param can take a file now; null when one can. */
export function NoParam({
  view,
}: {
  readonly view: SamplesheetsView;
}): JSX.Element | null {
  if (view.schema === "unreadable") return null;
  if (view.params.length === 0)
    return (
      <p>
        A samplesheet is a file given to a parameter, and{" "}
        <code>{view.script}</code> has none that takes a file. Drag Params onto
        the canvas and give it the type <code>Path</code>.
      </p>
    );
  if (!view.params.some(isFree))
    return (
      <p>
        {view.params.some((p) => p.badEntry)
          ? "No parameter is free. Open the list to see why."
          : "Every parameter that takes a file already has a samplesheet. Unlink one first."}
      </p>
    );
  return null;
}

/** A Select of the params that can name a file; one that names another is disabled. */
export function ParamSelect({
  view,
  value,
  onChange,
  id,
  labelId,
}: {
  readonly view: SamplesheetsView;
  readonly value: string;
  readonly onChange: (param: string) => void;
  readonly id: string;
  readonly labelId: string;
}): JSX.Element {
  const types = new Map(view.params.map((p) => [p.name, p.type]));
  return (
    <Select
      id={id}
      mono
      aria-labelledby={labelId}
      placeholder="Choose a parameter"
      value={value}
      onChange={onChange}
      options={view.params.map((p) => ({
        value: p.name,
        label: p.name,
        ...notPickable(p),
      }))}
      renderLabel={(option) => (
        <>
          <span className="sheet-option">{option.label}</span>{" "}
          <span className="sheet-type">{types.get(option.value)}</span>
        </>
      )}
    />
  );
}

/** Which columns a new file starts with: the record's when the param reads one. */
function ColumnsRow({
  param,
  value,
  onChange,
}: {
  readonly param: SamplesheetParamView | undefined;
  readonly value: Columns;
  readonly onChange: (columns: Columns) => void;
}): JSX.Element {
  const name = useId();
  const record = param?.record ?? null;
  const option = (of: Columns, label: JSX.Element | string): JSX.Element => (
    <label className="sheet-radio">
      <input
        type="radio"
        name={name}
        checked={value === of}
        onChange={() => onChange(of)}
      />
      <span>{label}</span>
    </label>
  );
  return (
    <FormRow label="Columns">
      {(c) => (
        <div
          id={c.id}
          className="sheet-radios"
          role="radiogroup"
          aria-labelledby={c.labelId}
        >
          {record === null
            ? null
            : option(
                "record",
                <>
                  From record <code>{record.name}</code> ({record.columns}{" "}
                  {record.columns === 1 ? "column" : "columns"})
                </>,
              )}
          {option("blank", "Start blank")}
        </div>
      )}
    </FormRow>
  );
}

type OnCreate = (
  param: string,
  path: string,
  columns: Columns,
) => Promise<ApplyOutcome | null>;

/** Creating a file, and the columns it starts with. */
function useCreate(
  onCreate: OnCreate,
  param: SamplesheetParamView | undefined,
) {
  const [picked, setColumns] = useState<Columns | null>(null);
  const [busy, setBusy] = useState(false);
  /** Why the last try was refused, and the path that is about. */
  const [refused, setRefused] = useState<[string, string] | null>(null);
  const columns: Columns =
    param?.record && picked !== "blank" ? "record" : "blank";
  /** Resolves to the refusal, or null when the file was made or a try is still running. */
  const create = async (
    name: string,
    path: string,
  ): Promise<[string, string] | null> => {
    if (busy) return null;
    setBusy(true);
    setRefused(null);
    const outcome = await onCreate(name, path, columns);
    const why: [string, string] | null =
      outcome === null
        ? ["Open a project to add a samplesheet.", ""]
        : outcome.ok
          ? null
          : [outcome.message, outcome.path ?? ""];
    setRefused(why);
    setBusy(false);
    return why;
  };
  return { columns, setColumns, busy, refused, setRefused, create };
}

/** The column that the None page and Add samplesheet share. */
export default function SamplesheetForm({
  view,
  adding,
  onCreate,
  onUseFile,
  onCancel,
  onWorkflow,
  onOpenParams,
}: {
  readonly view: SamplesheetsView;
  /** Add samplesheet, over a project that has some; else the page with none. */
  readonly adding: boolean;
  readonly onCreate: OnCreate;
  readonly onUseFile: () => void;
  readonly onCancel: () => void;
  readonly onWorkflow: () => void;
  readonly onOpenParams: () => void;
}): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  const fileField = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  useEffect(() => {
    if (adding) heading.current?.focus();
  }, [adding]);

  const name =
    picked !== null && view.params.some((p) => p.name === picked && isFree(p))
      ? picked
      : firstFreeParam(view.params);
  const param = view.params.find((p) => p.name === name);
  const path = typed ?? freshSheetPath(name, view.files);
  const { columns, setColumns, busy, refused, setRefused, create } = useCreate(
    onCreate,
    param,
  );
  const noParam = view.schema !== "unreadable" && view.params.length === 0;
  const atPath = refused !== null && refused[1] === path ? refused[0] : null;

  const cancel = adding ? (
    <button type="button" className="btn btn-ghost btn-lg" onClick={onCancel}>
      Cancel
    </button>
  ) : null;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape from any control of the form cancels it
    <div
      className="page-missing sheet-form"
      onKeyDown={(event) => {
        if (!adding || event.key !== "Escape") return;
        event.preventDefault();
        onCancel();
      }}
    >
      <h3 ref={heading} tabIndex={-1}>
        {noParam
          ? "Add a parameter first"
          : adding
            ? "Add a samplesheet"
            : "No samplesheets in this pipeline"}
      </h3>
      {noParam ? (
        <>
          <NoParam view={view} />
          <div className="page-missing-action">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={onWorkflow}
            >
              Go to Workflow
            </button>
            {cancel}
          </div>
        </>
      ) : (
        <>
          <p>
            {adding
              ? "A schema checks the samplesheet's columns before the run starts."
              : "That's fine if it doesn't read one. If it does, a schema checks the samplesheet's columns before the run starts."}
          </p>
          <div className="card page-card">
            <FormRow label="Parameter">
              {(c) => (
                <ParamSelect
                  id={c.id}
                  labelId={c.labelId}
                  view={view}
                  value={name}
                  onChange={(next) => {
                    setPicked(next);
                    setRefused(null);
                  }}
                />
              )}
            </FormRow>
            <FormRow
              label="File"
              help="Any name works. It starts from the name of the parameter."
              error={atPath}
              announce
            >
              {(c) => (
                <input
                  ref={fileField}
                  id={c.id}
                  type="text"
                  className="mono"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="e.g. assets/schema_reads.json"
                  value={name === "" && typed === null ? "" : path}
                  aria-describedby={c.describedBy}
                  aria-invalid={c.invalid}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    setRefused(null);
                  }}
                />
              )}
            </FormRow>
            <ColumnsRow param={param} value={columns} onChange={setColumns} />
          </div>
          <NoParam view={view} />
          {view.schema === "unreadable" ? (
            <p>
              <code>{PAGE_PATHS.params}</code> can't be read. Fix it first.{" "}
              <button type="button" className="btn-link" onClick={onOpenParams}>
                Open parameters
              </button>
            </p>
          ) : null}
          <MissingActions
            error={refused !== null && atPath === null ? refused[0] : null}
          >
            <button
              type="button"
              className="btn btn-primary btn-lg"
              ref={addButton}
              disabled={name === "" || view.schema === "unreadable"}
              aria-disabled={busy || undefined}
              onClick={() =>
                void create(name, path).then((why) => {
                  if (why === null) return;
                  if (why[1] === path) fileField.current?.focus();
                  else addButton.current?.focus();
                })
              }
            >
              {busy ? "Adding…" : "Add samplesheet"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={onUseFile}
            >
              Use a file in the project…
            </button>
            {cancel}
          </MissingActions>
          <p className="page-hint">
            {view.schema === "missing" ? (
              <>
                Also creates <code>{PAGE_PATHS.params}</code>, which links the
                file to the parameter.
              </>
            ) : (
              <>
                Also links the file to the parameter in{" "}
                <code>{PAGE_PATHS.params}</code>.
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}

/** A param names a file that isn't in the project: create it, or take the link off. */
export function MissingSheet({
  view,
  row,
  path,
  refusal,
  onCreate,
  onUnlink,
}: {
  readonly view: SamplesheetsView;
  readonly row: SamplesheetRow;
  readonly path: string;
  /** Why Unlink was refused. */
  readonly refusal?: string | null;
  readonly onCreate: OnCreate;
  readonly onUnlink: (param: string) => void;
}): JSX.Element {
  const param = view.params.find((p) => p.name === row.param);
  const { columns, setColumns, busy, refused, setRefused, create } = useCreate(
    onCreate,
    param,
  );
  return (
    <div className="page-missing sheet-form">
      <h3>Samplesheet schema not found</h3>
      <p>
        <code>--{row.param}</code> names <code>{path}</code>, which isn't in
        this project.
      </p>
      <div className="card page-card">
        <ColumnsRow param={param} value={columns} onChange={setColumns} />
      </div>
      <MissingActions
        hint={
          <>
            Adds <code>{path}</code>. You can undo this.
          </>
        }
        error={refused?.[0] ?? refusal ?? null}
      >
        <button
          type="button"
          className="btn btn-primary btn-lg"
          aria-disabled={busy || undefined}
          onClick={() => void create(row.param, path)}
        >
          Create file
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-lg"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return;
            setRefused(null);
            onUnlink(row.param);
          }}
        >
          Unlink
        </button>
      </MissingActions>
    </div>
  );
}

/** A param names something that isn't a path in the project. */
export function OutsideSheet({
  row,
  refusal,
  onUnlink,
}: {
  readonly row: SamplesheetRow;
  readonly refusal?: string | null;
  readonly onUnlink: (param: string) => void;
}): JSX.Element {
  return (
    <div className="page-missing sheet-form">
      <h3>This schema is outside the project</h3>
      <p>
        <code>--{row.param}</code> names <code>{row.value}</code>, which isn't a
        path in this project, so it can't be opened here.
      </p>
      <MissingActions error={refusal ?? null}>
        <button
          type="button"
          className="btn btn-secondary btn-lg"
          onClick={() => onUnlink(row.param)}
        >
          Unlink
        </button>
      </MissingActions>
    </div>
  );
}
