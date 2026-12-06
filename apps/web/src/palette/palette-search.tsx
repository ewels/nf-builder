import type { JSX } from "react";
import { ActionIcon } from "../ui/action-icons";

/** The search field of the palette (UX-11, ADR 0103): an icon, the placeholder and a `/` key hint. */
export function PaletteSearch({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  return (
    <search className="palette-search">
      <span className="palette-search-icon">
        <ActionIcon name="search" />
      </span>
      <input
        type="search"
        aria-label="Search components"
        placeholder="Search components"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onChange("");
          }
        }}
      />
      <kbd className="palette-search-key">/</kbd>
    </search>
  );
}
