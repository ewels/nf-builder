// The Review step of the Import route (F-319, UX-61): what would be imported, the files left out and why, and the ignore
// list. Back and Create are the dialog's buttons. Presentational (AR-31).
import { type JSX, useEffect, useRef } from "react";
import { ImportSummaryView } from "../import/import-summary";
import type { GithubImportView } from "../import/use-github-import";
import type { ImportSource } from "./import-section";
import type { ZipImportView } from "./zip-import";

export function ImportReview(props: {
  readonly source: ImportSource;
  readonly zip: ZipImportView;
  readonly github: GithubImportView;
}): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  // the step replaces the form, so focus moves to its heading (WCAG 2.4.3)
  useEffect(() => heading.current?.focus(), []);
  const { zip, github } = props;
  return (
    <section aria-labelledby="import-review-title">
      <h3 id="import-review-title" className="caps" ref={heading} tabIndex={-1}>
        Review
      </h3>
      {props.source === "zip" && zip.state.status === "ready" ? (
        <ImportSummaryView
          summary={zip.state.summary}
          ignore={zip.state.ignore}
          onIgnoreChange={zip.setIgnore}
        />
      ) : null}
      {props.source === "github" && github.state.status === "ready" ? (
        <ImportSummaryView
          summary={github.state.plan.summary}
          ignore={github.state.ignore}
          onIgnoreChange={github.setIgnore}
          breaches={github.state.plan.breaches}
          hasNextflow={github.state.plan.hasNextflow}
        />
      ) : null}
    </section>
  );
}
