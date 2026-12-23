// The Docs site page's view toggle (F-726, UX-85): Preview, or Split with the code beside it. One mode for the page,
// kept under the workflow's path; Publishing has none.
import type { JSX } from "react";
import { PAGE_PATHS } from "../shell/page-files";
import { usePageModeKeys } from "../views/page-modes";
import { PageModes } from "../views/page-panel";
import { DOCS_MODES } from "../views/view-mode";
import { shownPage } from "./docs-nav";
import { useDocs } from "./docs-store";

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
