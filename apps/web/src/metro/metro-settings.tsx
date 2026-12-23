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
import { type JSX, useId, useMemo, useRef, useState } from "react";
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
  const [editing, setEditing] = useState<string | null>(null);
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
  const line = disabled ? undefined : file.lines.find((l) => l.id === editing);
  return (
    <section className="metro-settings" aria-label="Map settings">
      <h3>Map settings</h3>
      <div className="metro-settings-fields" id={`${id}-fields`}>
        {open ? (
          <>
            <TitleField
              title={file.title}
              disabled={disabled}
              describedBy={note}
              onCommit={(title) => send({ title })}
              onError={setError}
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
                    setEditing(l.id);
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

const colourName = (line: MetroFileLine): string =>
  LINE_COLOUR_NAMES[line.colour?.toLowerCase() ?? ""] ?? "custom colour";

/** The title: sent on Enter or on leaving the field; Escape goes back to the map's. */
function TitleField({
  title,
  disabled,
  describedBy,
  onCommit,
  onError,
}: {
  readonly title: string | null;
  readonly disabled: boolean;
  readonly describedBy: string;
  readonly onCommit: (title: string) => Promise<string | null>;
  readonly onError: (error: string | null) => void;
}): JSX.Element {
  const [draft, setDraft] = useState(title ?? "");
  const [seen, setSeen] = useState(title);
  /** The value on its way, so leaving the field after Enter doesn't send it again. */
  const sent = useRef<string | null>(null);
  if (seen !== title) {
    setSeen(title);
    setDraft(title ?? "");
    sent.current = null;
  }
  const revert = (): void => {
    setDraft(title ?? "");
    onError(null);
  };
  const commit = (): void => {
    const value = draft.replace(/[\r\n]+/g, " ").trim();
    if (value === (title ?? "")) {
      setDraft(value);
      return;
    }
    if (value === "") {
      onError("Enter a title.");
      return;
    }
    if (sent.current === value) return;
    sent.current = value;
    void onCommit(value).then((refusal) => {
      if (refusal !== null) sent.current = null;
    });
  };
  return (
    <label className="metro-field">
      Title
      <input
        type="text"
        className="metro-title"
        value={draft}
        placeholder="e.g. my-pipeline"
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key !== "Escape") return;
          event.preventDefault();
          revert();
        }}
      />
    </label>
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
