// The Metro map page (F-720, ADR 0132): the map in nf-metro's editor over the whole page, or how to add one (F-727, ADR
// 0142). It works on assets/metro_map.mmd or another metro map of the project; the drawing of a map nf-builder didn't
// make is never written (F-724).
import { METRO_MMD_PATH, metroHash, svgSourceHash } from "@nf-builder/engine";
import { type JSX, lazy, useEffect } from "react";
import { useStore } from "zustand";
import { useWorkspace } from "../canvas/canvas-store";
import { candidateMmds } from "../metro/metro-files";
import { metroBadge, metroFileState } from "../metro/metro-state";
import { useMetro } from "../metro/metro-store";
import { downloadBytes } from "../project/download";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { LoadingState } from "../ui/state";
import { usePageMode } from "../views/page-modes";
import { PageModes, PagePanel } from "../views/page-panel";
import { METRO_MODES } from "../views/view-mode";
import { LazyBody, PageFrame, useKeepPageFocus } from "./page-frame";
import { pageStore } from "./page-store";

const MetroMissing = lazy(() => import("../metro/metro-missing"));
const MetroEditor = lazy(() => import("../metro/metro-editor"));
const MapPicker = lazy(() => import("../metro/map-picker"));

const TITLE = "Metro map";

/** The file the page works on: the one chosen while it is there (or is the main one), else the first map. */
function useMetroPath(): {
  readonly path: string;
  readonly present: boolean;
  /** The maps aren't read yet and only another one can be shown. */
  readonly pending: boolean;
  readonly mainPresent: boolean;
  /** Maps besides the main one. */
  readonly others: readonly string[];
} {
  const files = useWorkspace((s) => s.summary?.files);
  const maps = useMetro((s) => s.maps);
  const chosen = useStore(pageStore, (s) => s.files.metro);
  const has = (path: string): boolean =>
    files?.some((f) => f.path === path) === true;
  const kept = chosen !== null && (chosen === METRO_MMD_PATH || has(chosen));
  const path = kept ? chosen : (maps?.[0] ?? METRO_MMD_PATH);
  // so that the rest of the app knows which file the page shows
  useEffect(() => {
    if (!kept && path !== METRO_MMD_PATH)
      pageStore.getState().chooseFile("metro", path);
  }, [kept, path]);
  const present = has(path);
  const others = (maps ?? []).filter((p) => p !== METRO_MMD_PATH && has(p));
  if (path !== METRO_MMD_PATH && present && !others.includes(path))
    others.push(path);
  return {
    path,
    present,
    mainPresent: has(METRO_MMD_PATH),
    pending:
      maps === null &&
      !kept &&
      !present &&
      candidateMmds(files ?? []).length > 0,
    others,
  };
}

export function MetroPage(): JSX.Element {
  const { path, present, pending, mainPresent, others } = useMetroPath();
  const files = useMetro((s) => s.files);
  const foreignSvg = useMetro((s) => s.foreignSvg);
  const drawn = useMetro((s) => (s.drawing?.path === path ? s.drawing : null));
  const showDialog = useProjects((s) => s.showDialog);
  useKeepPageFocus(present ? "file" : "missing");
  const main = path === METRO_MMD_PATH;
  const picker =
    others.length === 0 ? undefined : (
      <LazyBody>
        <MapPicker path={path} mainPresent={mainPresent} others={others} />
      </LazyBody>
    );
  if (pending)
    return (
      <PageFrame title={TITLE}>
        <LoadingState>Loading…</LoadingState>
      </PageFrame>
    );
  if (!present)
    return (
      <PageFrame
        title={TITLE}
        path={path}
        picker={picker}
        badge={{ tone: "neutral", text: "Not created yet" }}
      >
        <LazyBody>
          <MetroMissing />
        </LazyBody>
      </PageFrame>
    );
  const mmd = files?.mmd ?? null;
  // any map but the main one is imported; until the file is read, nothing can be said about the main one
  const state = !main ? "imported" : mmd === null ? null : metroFileState(mmd);
  const imported = state === "imported";
  const foreign = !imported && foreignSvg;
  // the editor's drawing; in Code, where there is no editor, the saved one while it is the text's
  const saved =
    main && mmd !== null && svgSourceHash(files?.svg ?? "") === metroHash(mmd)
      ? (files?.svg ?? null)
      : null;
  const svg = drawn === null ? saved : drawn.svg;
  const download = (): void => {
    if (svg === null) return;
    const name = `${path.slice(path.lastIndexOf("/") + 1, -".mmd".length)}.svg`;
    downloadBytes(
      new TextEncoder().encode(svg),
      name,
      undefined,
      undefined,
      "image/svg+xml",
    );
  };
  return (
    <PageFrame
      title={TITLE}
      path={path}
      picker={picker}
      badge={state === null ? undefined : metroBadge(state)}
      actions={
        <>
          {main ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => showDialog({ kind: "regenerate-metro" })}
            >
              <ActionIcon name="sync" />
              Build from workflow…
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={svg === null}
            onClick={download}
          >
            <ActionIcon name="download" />
            Download SVG
          </button>
          <PageModes path={path} modes={METRO_MODES} />
        </>
      }
      layout="fill"
    >
      <div className="metro-body">
        <PagePanel
          path={path}
          modes={METRO_MODES}
          visual={
            <LazyBody message="The metro map couldn't load.">
              <MetroEditor path={path} imported={imported} foreign={foreign} />
            </LazyBody>
          }
        />
      </div>
    </PageFrame>
  );
}
