import type { JSX } from "react";
import { ActionIcon } from "../ui/action-icons";
// the field looks like the palette's: its input rules cover both
import "../palette/palette.css";

/**
 * The Files view's search field (UX-16, ADR-0130). Presentational: Escape clears it; ArrowDown and Enter are the
 * panel's.
 */
export function FileSearch({
  value,
  onChange,
  onKey,
}: {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly onKey?: (key: "ArrowDown" | "Enter") => void;
}): JSX.Element {
  return (
    <search className="files-search">
      <span className="files-search-icon">
        <ActionIcon name="search" />
      </span>
      <input
        type="search"
        aria-label="Search files"
        placeholder="e.g. main.nf or *.config"
        autoComplete="off"
        spellCheck={false}
        // bounds the recursion of the matcher over nested braces
        maxLength={1000}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={(e) => {
          // an input method's own Enter, arrows and Escape
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            onChange?.("");
          } else if (e.key === "ArrowDown" || e.key === "Enter") {
            e.preventDefault();
            onKey?.(e.key);
          }
        }}
      />
    </search>
  );
}
