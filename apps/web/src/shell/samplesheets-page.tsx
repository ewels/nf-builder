// The Samplesheets page (F-720, ADR 0132): the one samplesheet schema found through the parameters; F-721 adds the list.
import { schemaStatus } from "@nf-builder/engine";
import { type JSX, useEffect } from "react";
import { SchemaPane } from "../schema/schema-pane";
import { schemaStore, useSchema } from "../schema/schema-store";
import { useSamplesheetTarget } from "../schema/use-samplesheet-path";
import { LoadingState } from "../ui/state";
import { PageModes, PagePanel } from "../views/page-panel";
import { CONFIG_MODES } from "../views/view-mode";
import { PAGE_PATHS } from "./page-files";
import { PageFrame, useKeepPageFocus } from "./page-frame";
import { pageStore } from "./page-store";

const TITLE = "Samplesheets";

export function SamplesheetsPage(): JSX.Element {
  const target = useSamplesheetTarget();
  const path = target.status === "ready" ? target.path : null;
  const view = useSchema((s) =>
    path === null ? undefined : s.tabs[path]?.view,
  );
  useEffect(
    () => (path === null ? undefined : schemaStore.getState().watch(path)),
    [path],
  );
  useKeepPageFocus(`${target.status}:${path}`);
  switch (target.status) {
    case "loading":
      return (
        <PageFrame title={TITLE}>
          <LoadingState>Loading…</LoadingState>
        </PageFrame>
      );
    case "none":
      return (
        <PageFrame title={TITLE} badge={{ tone: "neutral", text: "None" }}>
          <div className="page-missing">
            <h3>No samplesheets in this pipeline</h3>
            <p>
              That's fine if it doesn't read one. If it does, a schema checks
              the samplesheet's columns before the run starts.
            </p>
          </div>
        </PageFrame>
      );
    case "unreadable":
      return (
        <PageFrame title={TITLE}>
          <div className="page-missing">
            <h3>The parameter schema can't be read</h3>
            <p>
              Samplesheets are found through <code>{PAGE_PATHS.params}</code>.
              Fix it on the Params page.
            </p>
            <div className="page-missing-action">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => pageStore.getState().open("params")}
              >
                Open Params
              </button>
            </div>
          </div>
        </PageFrame>
      );
    case "missing":
      return (
        <PageFrame
          title={TITLE}
          path={target.path}
          badge={{ tone: "neutral", text: "Not created yet" }}
        >
          <div className="page-missing">
            <h3>Samplesheet schema not found</h3>
            <p>
              {target.param === null ? null : (
                <>
                  <code>--{target.param}</code> names{" "}
                </>
              )}
              <code>{target.path}</code>, which isn't in this project.
            </p>
          </div>
        </PageFrame>
      );
    case "ready":
      return (
        <PageFrame
          title={TITLE}
          path={target.path}
          badge={view == null ? undefined : schemaStatus(view)}
          actions={<PageModes path={target.path} modes={CONFIG_MODES} />}
          layout="fill"
        >
          <PagePanel
            path={target.path}
            modes={CONFIG_MODES}
            visual={<SchemaPane path={target.path} />}
          />
        </PageFrame>
      );
  }
}
