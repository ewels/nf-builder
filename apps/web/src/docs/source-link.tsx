// F-726, UX-82: where a region's text is, and the marker on text the site leaves out.
import type { JSX } from "react";
import { Tooltip } from "../ui/tooltip";
import { openSource } from "./open-source";

export function SourceLink({
  path,
  line,
  range = { start: 0, end: 0 },
}: {
  readonly path: string;
  readonly line?: number;
  readonly range?: { readonly start: number; readonly end: number };
}): JSX.Element {
  return (
    <p className="docs-source">
      Defined in{" "}
      <button
        type="button"
        className="btn btn-link mono"
        onClick={() => openSource({ path, range })}
      >
        {line === undefined ? path : `${path}:${line}`}
      </button>
    </p>
  );
}

export const UNSHOWN = "nf-docs doesn't show this text.";

export function OffSite({ reason }: { readonly reason: string }): JSX.Element {
  return (
    <Tooltip text={reason}>
      <button type="button" className="docs-marker">
        Not on the site
      </button>
    </Tooltip>
  );
}
