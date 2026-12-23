// The Metro map page (F-720, ADR 0132): the map over the whole page, or how to add one. It works on
// assets/metro_map.mmd or another metro map of the project; a map nf-builder didn't make is drawn and never written
// (F-724).
import { METRO_MMD_PATH, METRO_SVG_PATH } from "@nf-builder/engine";
import { type JSX, lazy, useEffect } from "react";
import { useStore } from "zustand";
import { useWorkspace } from "../canvas/canvas-store";
import { candidateMmds } from "../metro/metro-files";
import { metroBadge } from "../metro/metro-state";
import { useMetro } from "../metro/metro-store";
import { useMetroOutOfDate } from "../metro/out-of-date";
import { useShownMap } from "../metro/shown-map";
import { downloadBytes } from "../project/download";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { LoadingState } from "../ui/state";
import { usePageMode } from "../views/page-modes";
import { PageModes, PagePanel } from "../views/page-panel";
import { METRO_MODES } from "../views/view-mode";
import { GlyphIcon } from "./icons";
import { LazyBody, PageFrame, useKeepPageFocus } from "./page-frame";
import { pageStore } from "./page-store";

const MetroMissing = lazy(() => import("../metro/metro-missing"));
const MetroPane = lazy(async () => ({
  default: (await import("../metro/metro-pane")).MetroPane,
}));

const MetroSettings = lazy(async () => ({
  default: (await import("../metro/metro-settings")).MetroSettings,
}));
const MapPicker = lazy(() => import("../metro/map-picker"));

const TITLE = "Metro map";
const NOTE = "nf-builder draws this map but doesn't change it. Edit it in Code";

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
  const session = useWorkspace((s) => s.session);
  const show = useMetro((s) => s.show);
  const map = useShownMap(path);
  const outOfDate = useMetroOutOfDate();
  const showDialog = useProjects((s) => s.showDialog);
  useKeepPageFocus(present ? "file" : "missing");
  useEffect(() => {
    if (present && session !== undefined) return show(path);
  }, [show, path, present, session]);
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
  const download = (): void => {
    if (map.svg === null) return;
    const name = map.inMemory
      ? `${path.slice(path.lastIndexOf("/") + 1, -".mmd".length)}.svg`
      : METRO_SVG_PATH.slice(METRO_SVG_PATH.lastIndexOf("/") + 1);
    downloadBytes(
      new TextEncoder().encode(map.svg),
      name,
      undefined,
      undefined,
      "image/svg+xml",
    );
  };
  const imported = map.state === "imported";
  return (
    <PageFrame
      title={TITLE}
      path={path}
      picker={picker}
      // until the file is read, nothing can be said about it
      badge={
        map.state === null
          ? undefined
          : metroBadge(map.state, main && outOfDate)
      }
      actions={
        <>
          {main ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => showDialog({ kind: "regenerate-metro" })}
            >
              <ActionIcon name="sync" />
              {imported ? "Replace with a generated map…" : "Regenerate…"}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={map.svg === null}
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
      <MetroBody
        path={path}
        note={
          imported
            ? `${NOTE}${main ? ", or replace it with one that follows the workflow" : ""}.${map.logoLeftOut ? " Its logo isn't drawn here." : ""}`
            : null
        }
      />
    </PageFrame>
  );
}

/**
 * The map and its code, with a bar under them in Map and Split: a generated map's settings (F-723, FI-55), or the note
 * that an imported one isn't changed (F-724).
 */
function MetroBody({
  path,
  note,
}: {
  readonly path: string;
  readonly note: string | null;
}): JSX.Element {
  const mode = usePageMode(path);
  const session = useWorkspace((s) => s.session);
  return (
    <div className="metro-body">
      <PagePanel
        path={path}
        modes={METRO_MODES}
        visual={
          <LazyBody message="The metro map couldn't load.">
            <MetroPane path={path} />
          </LazyBody>
        }
      />
      {mode === "code" ? null : note !== null ? (
        <p className="metro-imported-note" role="note">
          <GlyphIcon name="info" />
          {note}
        </p>
      ) : path === METRO_MMD_PATH ? (
        <LazyBody message="The map settings couldn't load.">
          <MetroSettings key={session} />
        </LazyBody>
      ) : null}
    </div>
  );
}
