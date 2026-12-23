// What the Docs site page puts in its page bar (F-726, UX-85): the file on show, and the view toggle, Preview or Split
// with the code beside it. One mode for the page, kept under the workflow's path; Publishing has none.
import type { JSX } from "react";
import { useReadOnly } from "../read-only/read-only-store";
import { PAGE_PATHS } from "../shell/page-files";
import { offeredMode, usePageMode, usePageModeKeys } from "../views/page-modes";
import { PageModes } from "../views/page-panel";
import { DOCS_MODES } from "../views/view-mode";
import { shownPage } from "./docs-nav";
import { useDocs } from "./docs-store";
import { sectionSpot } from "./section-spot";

/** The code's file in Split, else the shown section's source; Publishing is about the workflow. */
export function DocsPath(): JSX.Element {
  const nav = useDocs((s) => s.nav);
  const result = useDocs((s) => s.result);
  const at = useDocs((s) => s.at);
  const chosen = offeredMode(usePageMode(PAGE_PATHS.docs), DOCS_MODES);
  const split = !useReadOnly() && chosen === "split";
  const view = result === "refused" ? null : result;
  const page = shownPage(nav, view);
  const path =
    page === "publishing" || view === null
      ? PAGE_PATHS.docs
      : ((split ? at : null) ?? sectionSpot(page, view, nav)).path;
  return (
    <span className="page-path mono" title={path}>
      {path}
    </span>
  );
}

function Modes(): JSX.Element {
  usePageModeKeys(PAGE_PATHS.docs, DOCS_MODES);
  return <PageModes path={PAGE_PATHS.docs} modes={DOCS_MODES} />;
}

export default function DocsModes(): JSX.Element | null {
  const nav = useDocs((s) => s.nav);
  const result = useDocs((s) => s.result);
  const view = result === "refused" ? null : result;
  return shownPage(nav, view) === "publishing" ? null : <Modes />;
}
