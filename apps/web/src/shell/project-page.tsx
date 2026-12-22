// A rail page that isn't Workflow (F-719, ADR 0131): the page bar, the lazy body and the problems panel.
import { installedPackVersions } from "@nf-builder/engine";
import { type JSX, lazy, type ReactNode, Suspense, useEffect } from "react";
import { LoadBoundary } from "../code/load-boundary";
import { ProblemsPanel } from "../problems/problems-panel";
import { LoadingState } from "../ui/state";
import { PAGE_PATHS } from "./page-files";
import { type Page, pageStore } from "./page-store";
import "./page.css";

const SettingsPage = lazy(() => import("./settings-page"));
const InterimPage = lazy(() => import("./interim-pages"));

const languageVersions = installedPackVersions();

type ProjectPageName = Exclude<Page, "workflow">;

const TITLES: Record<ProjectPageName, string> = {
  params: "Params",
  samplesheets: "Samplesheet",
  config: "Config",
  metro: "Metro map",
  docs: "Docs site",
  github: "GitHub",
  settings: "Project settings",
};

export function PageFrame({
  title,
  path,
  actions,
  children,
}: {
  readonly title: string;
  readonly path?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <main className="page" aria-labelledby="page-title" tabIndex={-1}>
      <div className="page-bar">
        <h2 id="page-title" tabIndex={-1}>
          {title}
        </h2>
        {path === undefined ? null : (
          <span className="page-path mono">{path}</span>
        )}
        {actions}
      </div>
      <div className="page-body">{children}</div>
      <ProblemsPanel />
    </main>
  );
}

export function ProjectPage({
  page,
}: {
  readonly page: ProjectPageName;
}): JSX.Element {
  // a page just opened takes the focus at its title
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again when the page changes
  useEffect(() => {
    if (!pageStore.getState().focusPending) return;
    document.getElementById("page-title")?.focus();
    pageStore.getState().clearFocus();
  }, [page]);
  // nothing opens the GitHub page until F-722
  const path =
    page === "settings" || page === "github" ? undefined : PAGE_PATHS[page];
  return (
    <PageFrame title={TITLES[page]} path={path}>
      <LoadBoundary key={page} message="This page couldn't load.">
        <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
          {page === "settings" ? (
            <SettingsPage languageVersions={languageVersions} />
          ) : page === "github" ? (
            <div />
          ) : (
            <InterimPage page={page} />
          )}
        </Suspense>
      </LoadBoundary>
    </PageFrame>
  );
}
