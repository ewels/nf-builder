// The metro map being drawn (F-716, design States "Metro map rendering"): a spinner and one line; the first run also
// says the renderer is being fetched.
import type { JSX } from "react";
import { LoadingState } from "../ui/state";

export function MetroDrawing({
  firstRun,
}: {
  readonly firstRun: boolean;
}): JSX.Element {
  return (
    <div className="metro-drawing">
      <LoadingState>
        Drawing the metro map…
        {firstRun ? (
          <span className="hint metro-drawing-hint">
            {" "}
            First run loads nf-metro (about 17 MB), then it is cached.
          </span>
        ) : null}
      </LoadingState>
    </div>
  );
}
