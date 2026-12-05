import type { JSX } from "react";
import { Segmented } from "../ui/segmented";
import type { ModeOption, ViewMode } from "./view-mode";

/** The mode switch of a tab (UX-27): Graph or Preview, Split and Code; a radio group with roving focus and arrow keys. */
export function ViewModeToggle({
  modes,
  mode,
  onChange,
}: {
  readonly modes: readonly ModeOption[];
  readonly mode: ViewMode;
  readonly onChange: (mode: ViewMode) => void;
}): JSX.Element {
  return (
    <Segmented
      aria-label="View mode"
      className="view-mode-toggle"
      options={modes.map((m) => ({
        value: m.mode,
        label: m.label,
        shortcut: m.key.toUpperCase(),
      }))}
      value={mode}
      onChange={onChange}
      idOf={(m) => `view-mode-${m}`}
    />
  );
}
