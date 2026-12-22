// The rail page that isn't Workflow (F-719, F-720, ADR 0131), each in its frame with a lazy body.
import { installedPackVersions } from "@nf-builder/engine";
import { type JSX, lazy, Suspense, useEffect } from "react";
import { useStore } from "zustand";
import { LoadBoundary } from "../code/load-boundary";
import { LoadingState } from "../ui/state";
import { ConfigPage } from "./config-page";
import { DocsPage } from "./docs-page";
import { MetroPage } from "./metro-page";
import { PageFrame } from "./page-frame";
import { type Page, pageStore } from "./page-store";
import { ParamsPage } from "./params-page";
import { SamplesheetsPage } from "./samplesheets-page";

const SettingsPage = lazy(() => import("./settings-page"));

export { PageFrame };

const languageVersions = installedPackVersions();

type ProjectPageName = Exclude<Page, "workflow">;

/** Settings, and the GitHub page that nothing opens until F-722. */
function ProjectWidePage({
  page,
}: {
  readonly page: "github" | "settings";
}): JSX.Element {
  return (
    <PageFrame title={page === "github" ? "GitHub" : "Project settings"}>
      {page === "github" ? null : (
        <LoadBoundary message="This page couldn't load.">
          <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
            <SettingsPage languageVersions={languageVersions} />
          </Suspense>
        </LoadBoundary>
      )}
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
  switch (page) {
    case "params":
      return <ParamsPage />;
    case "samplesheets":
      return <SamplesheetsPage />;
    case "config":
      return <ConfigPage />;
    case "metro":
      return <MetroPage />;
    case "docs":
      return <DocsPage />;
    default:
      return <ProjectWidePage page={page} />;
  }
}
