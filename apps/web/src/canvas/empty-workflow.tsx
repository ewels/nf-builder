// The state of a workflow with nothing in it (F-714, UX-21): an overlay centred in the canvas pane, on the States artboard.
import type { JSX } from "react";
import { EmptyState } from "../ui/state";

export function EmptyWorkflow({
  readOnly,
  onSearch,
}: {
  readonly readOnly: boolean;
  readonly onSearch: () => void;
}): JSX.Element {
  return (
    <div className="canvas-empty">
      <EmptyState
        icon="plus"
        title="This workflow is empty"
        action={
          readOnly ? undefined : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onSearch}
            >
              Search components
            </button>
          )
        }
      >
        {readOnly
          ? undefined
          : "Drag a process from the palette, or press / to search components and modules."}
      </EmptyState>
    </div>
  );
}
