// The Docs site page (F-720, ADR 0132): docs publishing with nf-docs, set up or to be added.
import { type JSX, lazy, Suspense } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { LoadBoundary } from "../code/load-boundary";
import { getEngine } from "../engine/engine-client";
import { useEnginePreview } from "../engine/use-engine-preview";
import { LoadingState } from "../ui/state";
import { PAGE_PATHS } from "./page-files";
import { PageFrame, useKeepPageFocus } from "./page-frame";

const DocsSite = lazy(() => import("../project/docs-site"));

const PATH = PAGE_PATHS.docs;

export function DocsPage(): JSX.Element {
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === PATH) === true,
  );
  const { plan, error } = useEnginePreview(() =>
    getEngine().docsPublishingPreview(),
  );
  const setUp = plan !== null && plan.creates.length === 0 && !plan.readme;
  useKeepPageFocus(setUp ? "set-up" : "to-add");
  const badge = setUp
    ? ({ tone: "success", text: "Set up" } as const)
    : !present
      ? ({ tone: "neutral", text: "Not created yet" } as const)
      : plan === null
        ? undefined
        : ({ tone: "warning", text: "Files missing" } as const);
  return (
    <PageFrame title="Docs site" path={PATH} badge={badge}>
      <LoadBoundary message="This page couldn't load.">
        <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
          <DocsSite plan={plan} error={error} />
        </Suspense>
      </LoadBoundary>
    </PageFrame>
  );
}
