// A segmented control (F-707, QA-10, ADR 0098, ADR 0100): a few exclusive choices as a radio group of buttons with a
// roving tab stop. The arrow keys move and select, wrapping, and Home and End jump. `semantics="tabs"` makes it a
// tablist for a switch between panels (the sidebar), with `aria-controls` on each tab.
import type { JSX, KeyboardEvent } from "react";
import "./controls.css";
import type { SelectName } from "./listbox";
import { moveActive } from "./listbox-keys";

export interface SegmentedOption<V extends string> {
  readonly value: V;
  readonly label: string;
  /** Shown as "(G)" in the title and set as `aria-keyshortcuts`. */
  readonly shortcut?: string;
  readonly disabled?: boolean;
}

export type SegmentedProps<V extends string> = SelectName & {
  readonly options: readonly SegmentedOption<V>[];
  readonly value: V;
  readonly onChange: (value: V) => void;
  readonly idOf?: (value: V) => string;
  readonly semantics?: "radio" | "tabs";
  readonly panelIdOf?: (value: V) => string;
  readonly "aria-describedby"?: string;
  readonly "data-field"?: string;
  readonly size?: "sm" | "md";
  readonly className?: string;
};

export function Segmented<V extends string>(
  props: SegmentedProps<V>,
): JSX.Element {
  const {
    options,
    value,
    onChange,
    idOf,
    semantics = "radio",
    panelIdOf,
    size = "sm",
    className,
  } = props;
  const tabs = semantics === "tabs";
  const stop = options.some((o) => o.value === value)
    ? value
    : options.find((o) => !o.disabled)?.value;
  const buttons = (event: KeyboardEvent<HTMLDivElement>) =>
    [...event.currentTarget.querySelectorAll("button")] as HTMLButtonElement[];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const from = options.findIndex((o) => o.value === value);
    const moves = {
      ArrowRight: "next",
      ArrowLeft: "previous",
      ...(tabs ? {} : { ArrowDown: "next", ArrowUp: "previous" }),
      Home: "first",
      End: "last",
    } as Record<string, "next" | "previous" | "first" | "last">;
    const move = moves[event.key];
    if (move === undefined) return;
    event.preventDefault();
    const to = moveActive(options, from, move, true);
    const target = options[to];
    if (target === undefined) return;
    onChange(target.value);
    buttons(event)[to]?.focus();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the role is radiogroup or tablist, set from `semantics`
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: both roles take a name
    <div
      role={tabs ? "tablist" : "radiogroup"}
      className={["seg", size === "md" ? "is-md" : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      aria-label={props["aria-label"]}
      aria-labelledby={props["aria-labelledby"]}
      aria-describedby={props["aria-describedby"]}
      data-field={props["data-field"]}
      onKeyDown={onKeyDown}
    >
      {options.map((o) => {
        const chosen = o.value === value;
        return (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-checked is set for radios, aria-selected for tabs
          <button
            className="segmented-option"
            key={o.value}
            type="button"
            role={tabs ? "tab" : "radio"}
            id={idOf?.(o.value)}
            aria-checked={tabs ? undefined : chosen}
            aria-selected={tabs ? chosen : undefined}
            aria-controls={tabs ? panelIdOf?.(o.value) : undefined}
            aria-keyshortcuts={o.shortcut}
            title={
              o.shortcut === undefined
                ? undefined
                : `${o.label} (${o.shortcut})`
            }
            disabled={o.disabled}
            tabIndex={o.value === stop ? 0 : -1}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
