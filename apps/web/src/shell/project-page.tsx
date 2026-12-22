// The rail page that isn't Workflow (F-719, ADR 0131), each in its frame with a lazy body.
import { installedPackVersions } from "@nf-builder/engine";
import { type JSX, lazy, Suspense, useEffect } from "react";
import { useStore } from "zustand";
import { LoadBoundary } from "../code/load-boundary";
import { LoadingState } from "../ui/state";
import { ConfigPage } from "./config-page";
import { PAGE_PATHS } from "./page-files";
import { PageFrame } from "./page-frame";
import { type Page, pageStore } from "./page-store";
import { ParamsPage } from "./params-page";
import { SamplesheetsPage } from "./samplesheets-page";

const SettingsPage = lazy(() => import("./settings-page"));
const InterimPage = lazy(() => import("./interim-pages"));

export { PageFrame };

const languageVersions = installedPackVersions();

type ProjectPageName = Exclude<Page, "workflow">;

const TITLES: Record<
  Exclude<ProjectPageName, "params" | "samplesheets" | "config">,
  string
> = {
  metro: "Metro map",
  docs: "Docs site",
  github: "GitHub",
  settings: "Project settings",
};

/** The pages that are still a short way to a tab or a dialog. */
function Interim({
  page,
}: {
  readonly page: Exclude<ProjectPageName, "params" | "samplesheets" | "config">;
}): JSX.Element {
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

export function ProjectPage({
  page,
}: {
  readonly page: ProjectPageName;
}): JSX.Element {
  const pending = useStore(pageStore, (s) => s.focusPending);
  // a page or a file just opened takes the focus at the title, unless something in the page's body already has it
  useEffect(() => {
    if (!pending) return;
    const body = document.querySelector(".page-body");
    if (body?.contains(document.activeElement) !== true)
      document.getElementById("page-title")?.focus();
    pageStore.getState().clearFocus();
  }, [pending]);
  if (page === "params") return <ParamsPage />;
  if (page === "samplesheets") return <SamplesheetsPage />;
  if (page === "config") return <ConfigPage />;
  return <Interim page={page} />;
}
