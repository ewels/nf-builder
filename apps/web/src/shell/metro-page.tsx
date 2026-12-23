// The Metro map page (F-720, ADR 0132): the map of assets/metro_map.mmd over the whole page, or how to add one.
import { METRO_SVG_PATH } from "@nf-builder/engine";
import { type JSX, lazy } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { metroBadge, metroFileState } from "../metro/metro-state";
import { useMetro } from "../metro/metro-store";
import { useMetroOutOfDate } from "../metro/out-of-date";
import { downloadBytes } from "../project/download";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { usePageMode } from "../views/page-modes";
import { PageModes, PagePanel } from "../views/page-panel";
import { METRO_MODES } from "../views/view-mode";
import { PAGE_PATHS } from "./page-files";
import { LazyBody, PageFrame, useKeepPageFocus } from "./page-frame";

const MetroMissing = lazy(() => import("../metro/metro-missing"));
const MetroPane = lazy(async () => ({
  default: (await import("../metro/metro-pane")).MetroPane,
}));

const MetroSettings = lazy(async () => ({
  default: (await import("../metro/metro-settings")).MetroSettings,
}));

const PATH = PAGE_PATHS.metro;
const TITLE = "Metro map";

export function MetroPage(): JSX.Element {
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === PATH) === true,
  );
  const mmd = useMetro((s) => s.files?.mmd ?? null);
  const svg = useMetro((s) => s.files?.svg ?? null);
  const outOfDate = useMetroOutOfDate();
  const showDialog = useProjects((s) => s.showDialog);
  useKeepPageFocus(present ? "file" : "missing");
  if (!present)
    return (
      <PageFrame
        title={TITLE}
        path={PATH}
        badge={{ tone: "neutral", text: "Not created yet" }}
      >
        <LazyBody>
          <MetroMissing />
        </LazyBody>
      </PageFrame>
    );
  const download = (): void => {
    if (svg === null) return;
    downloadBytes(
      new TextEncoder().encode(svg),
      METRO_SVG_PATH.slice(METRO_SVG_PATH.lastIndexOf("/") + 1),
      undefined,
      undefined,
      "image/svg+xml",
    );
  };
  return (
    <PageFrame
      title={TITLE}
      path={PATH}
      // until the file is read, nothing can be said about it
      badge={
        mmd === null ? undefined : metroBadge(metroFileState(mmd), outOfDate)
      }
      actions={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => showDialog({ kind: "regenerate-metro" })}
          >
            <ActionIcon name="sync" />
            Regenerate…
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={svg === null}
            onClick={download}
          >
            <ActionIcon name="download" />
            Download SVG
          </button>
          <PageModes path={PATH} modes={METRO_MODES} />
        </>
      }
      layout="fill"
    >
      <MetroBody />
    </PageFrame>
  );
}

/** The map and its code, with the settings under them in Map and Split (F-723, FI-55). */
function MetroBody(): JSX.Element {
  const mode = usePageMode(PATH);
  const session = useWorkspace((s) => s.session);
  return (
    <div className="metro-body">
      <PagePanel
        path={PATH}
        modes={METRO_MODES}
        visual={
          <LazyBody message="The metro map couldn't load.">
            <MetroPane />
          </LazyBody>
        }
      />
      {mode === "code" ? null : (
        <LazyBody message="The map settings couldn't load.">
          <MetroSettings key={session} />
        </LazyBody>
      )}
    </div>
  );
}
