// The Map settings strip under the metro map (F-723, FI-55): title, style, legend, and each line's name and colour.
// Every change is one command and one undo step; the drawing follows. The view is presentational (AR-31).
import {
  type MetroFile,
  type MetroFileLine,
  type MetroLegend,
  type MetroStyle,
  readMetroFile,
  type UpdateMetroMap,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useMemo, useRef, useState } from "react";
import { projectStore } from "../project/project-store";
import { ChevronIcon } from "../shell/icons";
import { Select, type SelectOption } from "../ui/select";
import { LINE_COLOUR_NAMES } from "./line-colours";
import { LinePopover, Swatch } from "./line-popover";
import { metroFileState } from "./metro-state";
import { useMetro } from "./metro-store";
import { useMetroOutOfDate } from "./out-of-date";
import "./metro.css";

export type MetroSettingsChange = Omit<UpdateMetroMap, "kind">;

const STYLES: readonly SelectOption<MetroStyle>[] = [
  { value: "nfcore", label: "nf-core" },
  { value: "seqera", label: "Seqera" },
];
const LEGENDS: readonly SelectOption<MetroLegend>[] = [
  { value: "bottom", label: "Bottom" },
  { value: "bl", label: "Bottom left" },
  { value: "br", label: "Bottom right" },
  { value: "tl", label: "Top left" },
  { value: "tr", label: "Top right" },
  { value: "right", label: "Right" },
  { value: "none", label: "Hidden" },
];
const HAND_EDITED =
  "Edited by hand. Regenerate the map to change its settings.";

export function MetroSettingsView({
  file,
  disabledReason,
  open,
  onOpenChange,
  onChange,
}: {
  readonly file: MetroFile;
  /** Why nothing can be changed; null when it can. */
  readonly disabledReason: string | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Resolves to a refusal's message. */
  readonly onChange: (change: MetroSettingsChange) => Promise<string | null>;
}): JSX.Element {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  /** The line whose popover is open, and what it was then. */
  const [editing, setEditing] = useState<{
    readonly id: string;
    readonly was: string;
  } | null>(null);
  const section = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  // a refusal is about the map as it was
  const [seen, setSeen] = useState(file);
  if (seen !== file) {
    setSeen(file);
    setError(null);
  }
  const disabled = disabledReason !== null;
  const send = async (change: MetroSettingsChange): Promise<string | null> => {
    setError(null);
    const refusal = await onChange(change);
    setError(refusal);
    return refusal;
  };
  const note = `${id}-note`;
  const help = `${id}-help`;
  const line = disabled
    ? undefined
    : file.lines.find(
        (l) => l.id === editing?.id && identity(file, l) === editing.was,
      );
  // ids are positions: an open popover would apply to whatever line has this one now
  const stale = editing !== null && line === undefined ? editing.id : null;
  useEffect(() => {
    if (stale === null) return;
    const button = section.current?.querySelector<HTMLButtonElement>(
      `button[data-line="${stale}"]:not(:disabled)`,
    );
    (button ?? toggle.current)?.focus();
    setEditing(null);
  }, [stale]);
  return (
    <section ref={section} className="metro-settings" aria-label="Map settings">
      <h3>Map settings</h3>
      <div className="metro-settings-fields" id={`${id}-fields`}>
        {open ? (
          <>
            <TitleField
              title={file.title}
              disabled={disabled}
              describedBy={note}
              onCommit={(title) => send({ title })}
            />
            <div className="metro-field">
              <span aria-hidden="true">Style</span>
              <Select
                aria-label="Style"
                className="metro-select-style"
                value={file.style}
                options={STYLES}
                disabled={disabled}
                aria-describedby={disabled ? note : undefined}
                onChange={(style) => void send({ style })}
              />
            </div>
            <div className="metro-field">
              <span aria-hidden="true">Legend</span>
              <Select
                aria-label="Legend"
                className="metro-select-legend"
                value={file.legend}
                options={LEGENDS}
                disabled={disabled}
                aria-describedby={help}
                onChange={(legend) => void send({ legend })}
              />
            </div>
            <div className="metro-settings-notes">
              <span id={note}>
                {disabledReason ?? "The title is also the pipeline's name."}
              </span>
              <span id={help}>
                A corner legend moves below the map when it would cover it.
              </span>
            </div>
          </>
        ) : null}
      </div>
      <button
        ref={toggle}
        type="button"
        className="btn btn-ghost btn-sm metro-settings-toggle"
        aria-expanded={open}
        aria-controls={`${id}-fields ${id}-lines`}
        onClick={() => onOpenChange(!open)}
      >
        {open ? "Hide" : "Show"}
        <ChevronIcon direction={open ? "down" : "right"} />
      </button>
      <div className="metro-settings-more" id={`${id}-lines`}>
        {error === null ? null : (
          <p className="metro-settings-error" role="alert">
            {error}
          </p>
        )}
        {open && file.lines.length > 0 ? (
          <ul className="metro-lines">
            {file.lines.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  className="metro-line"
                  data-line={l.id}
                  aria-haspopup="dialog"
                  aria-expanded={line?.id === l.id}
                  disabled={disabled}
                  aria-describedby={disabled ? note : undefined}
                  onClick={(event) => {
                    anchor.current = event.currentTarget;
                    setEditing({ id: l.id, was: identity(file, l) });
                  }}
                >
                  <Swatch colour={l.colour} />
                  <span className="metro-line-name" title={l.name}>
                    {l.name}
                  </span>
                  <span className="metro-line-colour">{colourName(l)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {open && line !== undefined ? (
        <LinePopover
          key={line.id}
          line={line}
          anchor={anchor}
          onApply={(change) => void send({ line: { id: line.id, ...change } })}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

/** What a line's popover was opened on: its id, name, colour and last station. */
const identity = (file: MetroFile, line: MetroFileLine): string =>
  JSON.stringify([
    line.id,
    line.name,
    line.colour,
    file.stations[line.path[0] ?? -1]?.id,
  ]);

const colourName = (line: MetroFileLine): string =>
  LINE_COLOUR_NAMES[line.colour?.toLowerCase() ?? ""] ?? "custom colour";

/** The title: sent on Enter or on leaving the field; Escape goes back to the map's. */
function TitleField({
  title,
  disabled,
  describedBy,
  onCommit,
}: {
  readonly title: string | null;
  readonly disabled: boolean;
  readonly describedBy: string;
  readonly onCommit: (title: string) => Promise<string | null>;
}): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState(title ?? "");
  const [seen, setSeen] = useState(title);
  /** The value on its way, so leaving the field after Enter doesn't send it again. */
  const [sent, setSent] = useState<string | null>(null);
  /** The field's own error, apart from the engine's refusals: it stays while the field is empty. */
  const [error, setError] = useState<string | null>(null);
  if (seen !== title) {
    setSeen(title);
    setSent(null);
    // what was typed after sending stays
    if (sent === null || draft.trim() === sent) {
      setDraft(title ?? "");
      setError(null);
    }
  }
  const revert = (): void => {
    setDraft(title ?? "");
    setError(null);
  };
  const commit = (): void => {
    const value = draft.trim();
    if (value === (title ?? "")) {
      setDraft(value);
      return;
    }
    if (value === "") {
      setError("Enter a title.");
      return;
    }
    if (sent === value) return;
    setSent(value);
    void onCommit(value).then((refusal) => {
      if (refusal !== null) setSent(null);
    });
  };
  return (
    <div className="metro-title-field">
      <label className="metro-field">
        Title
        <input
          type="text"
          className="metro-title"
          value={draft}
          placeholder="e.g. my-pipeline"
          disabled={disabled}
          aria-invalid={error === null ? undefined : true}
          aria-describedby={
            error === null ? describedBy : `${id} ${describedBy}`
          }
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key !== "Escape") return;
            event.preventDefault();
            revert();
          }}
        />
      </label>
      {error === null ? null : (
        <p id={id} className="metro-title-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The strip for the project's map; nothing for a map nf-builder didn't make. */
export function MetroSettings(): JSX.Element | null {
  const mmd = useMetro((s) => s.files?.mmd ?? null);
  const open = useMetro((s) => s.settingsOpen);
  const setOpen = useMetro((s) => s.setSettingsOpen);
  const outOfDate = useMetroOutOfDate();
  const file = useMemo(() => (mmd === null ? null : readMetroFile(mmd)), [mmd]);
  if (file === null) return null;
  return (
    <MetroSettingsView
      file={file}
      disabledReason={
        outOfDate || metroFileState(mmd) === "edited" ? HAND_EDITED : null
      }
      open={open}
      onOpenChange={setOpen}
      onChange={(change) =>
        projectStore()
          .getState()
          .updateMetroMap(change)
          .then(() => null, messageOf)
      }
    />
  );
}
