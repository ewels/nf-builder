// The Parameters page (F-720, ADR 0132): the schema builder for nextflow_schema.json, or how to create it.
import { schemaStatus } from "@nf-builder/engine";
import { type JSX, lazy, Suspense, useEffect } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { LoadBoundary } from "../code/load-boundary";
import { SchemaPane } from "../schema/schema-pane";
import { schemaStore, useSchema } from "../schema/schema-store";
import { LoadingState } from "../ui/state";
import { PageModes, PagePanel } from "../views/page-panel";
import { CONFIG_MODES } from "../views/view-mode";
import { PAGE_PATHS } from "./page-files";
import { PageFrame, useKeepPageFocus } from "./page-frame";

const ParamsMissing = lazy(() => import("../schema/params-missing"));

const PATH = PAGE_PATHS.params;
const TITLE = "Parameters";

export function ParamsPage(): JSX.Element {
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === PATH) === true,
  );
  const view = useSchema((s) => s.tabs[PATH]?.view);
  useEffect(() => schemaStore.getState().watch(PATH), []);
  useKeepPageFocus(present ? "file" : "missing");
  if (!present)
    return (
      <PageFrame
        title={TITLE}
        path={PATH}
        badge={{ tone: "neutral", text: "Not created yet" }}
      >
        <LoadBoundary message="This page couldn't load.">
          <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
            <ParamsMissing />
          </Suspense>
        </LoadBoundary>
      </PageFrame>
    );
  return (
    <PageFrame
      title={TITLE}
      path={PATH}
      // until the new file's view arrives, the last one still says it was missing
      badge={
        view == null || view.status === "missing"
          ? undefined
          : schemaStatus(view)
      }
      actions={<PageModes path={PATH} modes={CONFIG_MODES} />}
      layout="fill"
    >
      <PagePanel
        path={PATH}
        modes={CONFIG_MODES}
        visual={<SchemaPane path={PATH} />}
      />
    </PageFrame>
  );
}
