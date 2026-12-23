// The Docs site page once docs publishing is set up (F-726, UX-80 to UX-84, ADR 0139): a preview of the site that is
// edited in place. Its chunk holds the editor, so nothing of it is in the initial bundle.
import type { DocsPublishingPreview, DocsView } from "@nf-builder/engine";
import { type JSX, useEffect } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import DocsSite from "../project/docs-site";
import { useReadOnly } from "../read-only/read-only-store";
import { RichTextToolbar } from "../rich-text/toolbar";
import { PAGE_PATHS } from "../shell/page-files";
import { ErrorState, LoadingState } from "../ui/state";
import { offeredMode, usePageMode } from "../views/page-modes";
import { FileCode, PanelLayout } from "../views/page-panel";
import { DOCS_MODES } from "../views/view-mode";
import { Declarations } from "./declarations";
import { DocsNavigation, SECTIONS, shownPage } from "./docs-nav";
import { type DocsNav, docsStore, useDocs } from "./docs-store";
import { FileEditor } from "./file-editor";
import { Overview } from "./overview";
import { Parameters } from "./parameters";
import { sectionSpot } from "./section-spot";
import { SourceLink } from "./source-link";
import "./docs.css";

const FILES = {
  usage: ["docs/usage.md", "Usage"],
  output: ["docs/output.md", "Output"],
} as const;

/** The file beside the preview: the field last used, else the section's (UX-85). */
function Code({
  view,
  page,
  nav,
}: {
  readonly view: DocsView;
  readonly page: DocsNav["page"];
  readonly nav: DocsNav;
}): JSX.Element {
  const session = useWorkspace((s) => s.session);
  const at = useDocs((s) => s.at);
  const spot = at ?? sectionSpot(page, view, nav);
  // a file added or removed is read afresh
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === spot.path) === true,
  );
  return (
    <div className="docs-code">
      <FileCode
        key={`${session}:${spot.path}:${present}`}
        path={spot.path}
        mark={spot.range}
        shared
        wrap
      />
    </div>
  );
}

function RepositoryPage({
  page,
}: {
  readonly page: "usage" | "output";
}): JSX.Element {
  const [path, title] = FILES[page];
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === path) === true,
  );
  return (
    <>
      {/* the file has its own title */}
      <h3 className={present ? "visually-hidden" : "docs-h1"}>{title}</h3>
      <p className="docs-note">
        nf-docs doesn't publish this page yet. It is in the repository only.
      </p>
      {present ? (
        <>
          <SourceLink path={path} />
          <FileEditor key={path} path={path} label={title} />
        </>
      ) : (
        <p className="docs-note">
          {path} isn't in the project.{" "}
          <button
            type="button"
            className="btn btn-link"
            onClick={() => docsStore.getState().go({ page: "publishing" })}
          >
            Open Publishing
          </button>
        </p>
      )}
    </>
  );
}

function Page({
  page,
  view,
  nav,
}: {
  readonly page: Exclude<DocsNav["page"], "publishing">;
  readonly view: DocsView;
  readonly nav: DocsNav;
}): JSX.Element {
  if (page === "overview") return <Overview view={view} />;
  if (page === "parameters") return <Parameters view={view} />;
  if (page === "usage" || page === "output")
    return <RepositoryPage page={page} />;
  const title = SECTIONS.find(([name]) => name === page)?.[1] ?? "";
  return <Declarations title={title} list={view[page]} nav={nav} />;
}

export default function DocsPreview({
  plan,
  setUp,
  error,
}: {
  readonly plan: DocsPublishingPreview | null;
  readonly setUp: boolean;
  readonly error: string | null;
}): JSX.Element {
  useEffect(() => docsStore.getState().watch(), []);
  const result = useDocs((s) => s.result);
  const message = useDocs((s) => s.message);
  const nav = useDocs((s) => s.nav);
  const readOnly = useReadOnly();
  const view = result === "refused" ? null : result;
  const page = shownPage(nav, view);
  // the workflow is there, so what is listed here is what still isn't
  const missing = plan
    ? plan.creates.length +
      (plan.readme && !plan.creates.includes("README.md") ? 1 : 0)
    : 0;
  const chosen = offeredMode(usePageMode(PAGE_PATHS.docs), DOCS_MODES);
  const mode = page === "publishing" || readOnly ? "preview" : chosen;
  const main = (
    <div className="docs-main">
      {page === "publishing" || readOnly ? null : (
        <div className="docs-toolbar">
          <RichTextToolbar />
        </div>
      )}
      {/* a section of its own for each page, so each starts at its top */}
      <div className="docs-scroll" key={page}>
        {page === "publishing" ? (
          <DocsSite plan={plan} setUp={setUp} error={error} pagesStep />
        ) : (
          <div className="docs-page">
            {result === "refused" ? (
              <ErrorState>
                Couldn't read the documentation: {message}
              </ErrorState>
            ) : view === null ? (
              <LoadingState>Loading…</LoadingState>
            ) : (
              <Page page={page} view={view} nav={nav} />
            )}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <div className="docs-preview" data-view-mode={mode}>
      <DocsNavigation view={view} nav={nav} missing={missing} />
      <div
        className="page-panel"
        id="page-panel"
        tabIndex={-1}
        data-view-mode={mode}
      >
        <PanelLayout
          mode={mode}
          visual={main}
          code={view && <Code view={view} page={page} nav={nav} />}
        />
      </div>
    </div>
  );
}
