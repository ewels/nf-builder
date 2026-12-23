// One metro line's name and colour (F-723, FI-55): a popover over its button. Nothing changes until Apply or Enter;
// Escape, Cancel or a press outside discards. Presentational (AR-31).
import { LINE_COLOURS, type MetroFileLine } from "@nf-builder/engine";
import {
  type JSX,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useAnchoredPopup } from "../ui/popover";
import { LINE_COLOUR_NAMES } from "./line-colours";

export interface LineChange {
  readonly name?: string;
  readonly colour?: string;
}

export function LinePopover({
  line,
  anchor,
  onApply,
  onClose,
}: {
  readonly line: MetroFileLine;
  /** The line's button: the popover sits by it and gives the focus back to it. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly onApply: (change: LineChange) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(line.name);
  const current = line.colour?.toLowerCase() ?? "";
  // a hand-written colour outside the palette stays current until another is picked
  const custom = !LINE_COLOURS.includes(current);
  const [colour, setColour] = useState(current);
  const placed = useAnchoredPopup(anchor, popup, true, onClose, {
    matchWidth: false,
    maxHeight: 440,
  });
  useEffect(() => field.current?.focus(), []);
  const close = (): void => {
    anchor.current?.focus();
    onClose();
  };
  const apply = (): void => {
    const change: LineChange = {
      ...(name === line.name || (line.automatic && name.trim() === "")
        ? {}
        : { name }),
      ...(colour !== current ? { colour } : {}),
    };
    close();
    if (Object.keys(change).length > 0) onApply(change);
  };
  return (
    <div
      ref={popup}
      className="metro-line-popover"
      role="dialog"
      aria-label={`Line ${line.name}`}
      // where the Popover API is missing it is fixed in place (and stays focusable)
      popover={"showPopover" in HTMLElement.prototype ? "manual" : undefined}
      style={placed.style}
      data-placement={placed.placement}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          ref={field}
          id={`${id}-name`}
          type="text"
          value={name}
          placeholder="Automatic"
          aria-describedby={`${id}-hint`}
          onChange={(event) => setName(event.target.value)}
        />
        <p id={`${id}-hint`} className="hint">
          Leave it empty for the automatic name.
        </p>
        <fieldset>
          <legend>Colour</legend>
          {custom ? (
            <label>
              <input
                type="radio"
                name={`${id}-colour`}
                checked={colour === current}
                disabled
                readOnly
              />
              <Swatch colour={line.colour} />
              {line.colour === null ? "Custom" : `Custom (${line.colour})`}
            </label>
          ) : null}
          {LINE_COLOURS.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={`${id}-colour`}
                checked={colour === value}
                onChange={() => setColour(value)}
              />
              <Swatch colour={value} />
              {LINE_COLOUR_NAMES[value]}
            </label>
          ))}
        </fieldset>
        <div className="metro-line-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={close}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm">
            Apply
          </button>
        </div>
      </form>
    </div>
  );
}

/** The line's colour as a short stroke; the colour's name is always beside it. */
export function Swatch({
  colour,
}: {
  readonly colour: string | null;
}): JSX.Element {
  return (
    <span
      className="metro-swatch"
      aria-hidden="true"
      style={colour === null ? undefined : { background: colour }}
    />
  );
}
