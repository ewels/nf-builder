import type { JSX } from "react";
import type { DesignKind } from "../glyphs";

/** The kind's letter on its tint (ADR 0103, QA-12): the letter and the tint together say the kind without the icon. */
export function KindBadge({
  letter,
  kind,
  size = "sm",
}: {
  readonly letter: string;
  readonly kind: DesignKind;
  readonly size?: "sm" | "lg";
}): JSX.Element {
  return (
    <span
      className={`badge k-${kind} kind-badge${size === "lg" ? " kind-badge-lg" : ""}`}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
