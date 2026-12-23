// The line above a samplesheet schema's table (F-721, FI-13): the param whose file it checks, Unlink, and how it compares
// with the param's record.
import type { SamplesheetRow, SamplesheetsView } from "@nf-builder/engine";
import { type JSX, useId, useRef } from "react";
import { problemsStore } from "../problems/problems-store";
import { CheckIcon, GlyphIcon } from "../shell/icons";
import { PAGE_PATHS } from "../shell/page-files";
import { Select } from "../ui/select";
import { notPickable } from "./samplesheet-form";

function RecordStatus({
  row,
  script,
}: {
  readonly row: SamplesheetRow;
  readonly script: string;
}): JSX.Element | null {
  // a file that isn't a samplesheet schema isn't compared with anything
  if (row.status !== "ok") return null;
  const { record, warnings, suggestions } = row;
  if (record === null)
    return (
      <span className="sheet-status muted">
        No record type matches this samplesheet schema.
      </span>
    );
  const name = <code>{record.name}</code>;
  const found = warnings + suggestions;
  if (found === 0)
    return (
      <span className="sheet-status is-match">
        <CheckIcon />
        <span>
          Matches record {name}
          {record.path === script ? null : (
            <>
              {" "}
              in <code>{record.path}</code>
            </>
          )}
        </span>
      </span>
    );
  return (
    <button
      type="button"
      className="sheet-status btn btn-ghost"
      onClick={() =>
        problemsStore.getState().show(warnings > 0 ? "problems" : "suggestions")
      }
    >
      <GlyphIcon name="warning" />
      <span>
        {found === 1 ? "1 difference" : `${found} differences`} from record{" "}
        {name}
      </span>
    </button>
  );
}

export default function SamplesheetHead({
  view,
  row,
  path,
  refusal,
  onLink,
  onUnlink,
  onOpenParams,
}: {
  readonly view: SamplesheetsView;
  /** The row of the param that names the file; null when none does. */
  readonly row: SamplesheetRow | null;
  readonly path: string;
  /** Why the last link or unlink was refused. */
  readonly refusal?: string | null;
  readonly onLink: (param: string, from?: string) => void;
  /** Resolves once the command is done, so the focus can move to the Select. */
  readonly onUnlink: (param: string) => Promise<{ ok: boolean } | null | void>;
  readonly onOpenParams: () => void;
}): JSX.Element {
  const labelId = useId();
  const select = useRef<HTMLButtonElement>(null);
  const unreadable = view.schema === "unreadable";
  // a samplesheet schema that is listed only while a parameter names it (ADR 0133)
  const kept =
    row === null &&
    !view.unlinked.some((u) => u.path === path) &&
    view.files.some((f) => f.path === path && f.accepted);
  return (
    <div className="sheet-head">
      <div className="sheet-head-line">
        <span id={labelId}>Checks the file given to</span>
        <Select
          ref={select}
          mono
          aria-labelledby={labelId}
          placeholder="Choose a parameter"
          disabled={unreadable}
          value={row?.param ?? ""}
          options={view.params.map((p) => ({
            value: p.name,
            label: `--${p.name}`,
            ...notPickable(p, row?.param),
          }))}
          onChange={(param) => onLink(param, row?.param)}
        />
        {row === null ? null : (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label={`Unlink ${path} from --${row.param}`}
              onClick={() =>
                void onUnlink(row.param).then((outcome) => {
                  // a refused one leaves the focus on the button
                  if (outcome?.ok !== false) select.current?.focus();
                })
              }
            >
              Unlink
            </button>
            <RecordStatus row={row} script={view.script} />
          </>
        )}
      </div>
      {unreadable ? (
        <p className="sheet-note">
          <code>{PAGE_PATHS.params}</code> can't be read, so what links this
          file isn't known.{" "}
          <button type="button" className="btn-link" onClick={onOpenParams}>
            Open parameters
          </button>
        </p>
      ) : kept ? (
        <p className="sheet-note">
          This file belongs to a registry module or an included pipeline, so
          it's listed only while a parameter uses it.
        </p>
      ) : row === null ? (
        <p className="sheet-note">
          No parameter uses this file, so a run won't check anything against it.
        </p>
      ) : null}
      {refusal ? (
        <p className="sheet-error" role="alert">
          {refusal}
        </p>
      ) : null}
    </div>
  );
}
