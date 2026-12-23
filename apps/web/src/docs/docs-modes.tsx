// What the Docs site page puts in its page bar (F-726, UX-85): the file on show, and the view toggle, Preview or Split
// with the code beside it. One mode for the page, kept under the workflow's path; Publishing has none.
import type { JSX } from "react";
import { PAGE_PATHS } from "../shell/page-files";
import { usePageModeKeys } from "../views/page-modes";
import { PageModes } from "../views/page-panel";
import { DOCS_MODES } from "../views/view-mode";
import { useDocsPage } from "./docs-nav";
import { useDocs } from "./docs-store";
import { sectionSpot } from "./section-spot";

/** The code's file in Split, else the shown section's source; Publishing is about the workflow. */
export function DocsPath(): JSX.Element {
  const { nav, view, page, mode } = useDocsPage();
  const at = useDocs((s) => s.at);
  const path =
    page === "publishing" || view === null
      ? PAGE_PATHS.docs
      : ((mode === "split" ? at : null) ?? sectionSpot(page, view, nav)).path;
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
  return useDocsPage().page === "publishing" ? null : <Modes />;
}
