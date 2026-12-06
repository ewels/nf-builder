// The head of a Configure section (F-711, UX-41, ADR 0103): the title as an h3 and, where rows can be added, the section's
// Add button at the right, a ghost button in the accent colour with a plus. Presentational.
import type { JSX, Ref } from "react";
import { GlyphIcon } from "../shell/icons";

export function SectionHead({
  id,
  title,
  addLabel,
  onAdd,
  addRef,
}: {
  /** The id of the h3, which names the section. */
  readonly id: string;
  readonly title: string;
  readonly addLabel?: string;
  readonly onAdd?: () => void;
  readonly addRef?: Ref<HTMLButtonElement>;
}): JSX.Element {
  return (
    <div className="popup-section-head">
      <h3 id={id}>{title}</h3>
      {onAdd ? (
        <button
          ref={addRef}
          type="button"
          className="btn btn-ghost btn-sm popup-add"
          onClick={onAdd}
        >
          <GlyphIcon name="plus" />
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}
