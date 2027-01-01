// The Metro map page's Map: nf-metro's editor in a frame, what the editor couldn't draw, and beside it what differs from
// the workflow (F-727, FI-54, FI-55, ADR 0142). The messages are `editor-controller.ts`.
import {
  isBuiltMap,
  METRO_MMD_PATH,
  METRO_SVG_PATH,
  metroHash,
  svgSourceHash,
} from "@nf-builder/engine";
import { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { getEngine, onEngineChange } from "../engine/engine-client";
import { isReadOnly, useReadOnly } from "../read-only/read-only-store";
import { pageStore } from "../shell/page-store";
import { themeStore, useTheme } from "../theme/theme-store";
import { Notice } from "../ui/notice";
import { toast } from "../ui/toast-store";
import { choosePageMode } from "../views/page-modes";
import {
  createEditorController,
  type EditorController,
} from "./editor-controller";
import { metroErrorText } from "./error-text";
import { MetroDifferencesPanel } from "./metro-differences";
import { editMetro, setMetroDrawing, useMetro } from "./metro-store";
import "./metro.css";

/** How long the editor's page may take to answer, and its first drawing to arrive (the runtime is about 17 MB). */
const LOAD_MS = 30_000;
const DRAW_MS = 150_000;
const WATCH_MS = 1000;

const SRC = `${import.meta.env.BASE_URL}metro/playground/index.html`;

/** Saves the drawing of the main map, unless the SVG is already that of this text. */
async function saveDrawing(mmd: string, svg: string): Promise<void> {
  if (!isBuiltMap(mmd)) return;
  const existing = await getEngine().readFile(METRO_SVG_PATH);
  if (existing !== null && svgSourceHash(existing) === metroHash(mmd)) return;
  // a refusal is fine: the SVG is the user's own, or the map changed again
  await getEngine().setMetroSvg({ mmd, svg });
}

export default function MetroEditor({
  path,
  imported,
  foreign,
}: {
  readonly path: string;
  /** nf-builder didn't build this map, so its drawing isn't saved. */
  readonly imported: boolean;
  /** The SVG at the metro path isn't the builder's own. */
  readonly foreign: boolean;
}): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const controller = useRef<EditorController | null>(null);
  const release = useRef<() => void>(() => {});
  const state = useRef({ ready: false, settled: false });
  const [ready, setReady] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const drawing = useMetro((s) =>
    s.drawing?.path === path ? s.drawing : null,
  );
  const readOnly = useReadOnly();
  const theme = useTheme((s) => s.resolved);

  // before paint, so that the frame's first message is heard
  useLayoutEffect(() => {
    const session = canvasStore.getState().session;
    const here = (): boolean => canvasStore.getState().session === session;
    const made = createEditorController({
      frame: () => frame.current?.contentWindow,
      origin: location.origin,
      post: (message) =>
        frame.current?.contentWindow?.postMessage(message, location.origin),
      read: async () => (here() ? getEngine().readFile(path) : null),
      write: async (text) => {
        // the session and the path are this editor's: a change never lands in another project or map
        const outcome = await canvasStore
          .getState()
          .apply({ kind: "replaceFileText", path, text }, session, {
            label: "Edit metro map",
          });
        return outcome.ok ? null : `Couldn't save the map: ${outcome.message}`;
      },
      save: async (mmd, svg) => {
        if (path === METRO_MMD_PATH && here()) await saveDrawing(mmd, svg);
      },
      ready: () => {
        state.current.ready = true;
        setReady(true);
      },
      drawn: (next) => {
        state.current.settled = true;
        setFailure(null);
        setMetroDrawing(path, next);
      },
      history: (action) => canvasStore.getState()[action](session),
      failed: (error) => {
        state.current.settled = true;
        setFailure(error);
        // the map is then drawn as when the page isn't open
        release.current();
      },
      refused: (message) => {
        toast({ text: message, tone: "error", key: "metro-editor" });
        setRefusals((n) => n + 1);
      },
      readOnly: isReadOnly,
      theme: () => themeStore.getState().resolved,
    });
    controller.current = made;
    window.addEventListener("message", made.receive);
    // while this is open, it draws the map
    release.current = editMetro(path);
    const unflush = canvasStore.getState().registerFlush(made.flush);
    // leaving the map takes the frame away, and an unsent change with it
    const unhold = pageStore
      .getState()
      .hold(() => (made.busy() ? made.flush() : null));
    const unchange = onEngineChange((change) => {
      if (change.files.some((f) => f.path === path)) void made.sync();
      // the picture went: loading the map again draws it, and that drawing is saved
      else if (
        path === METRO_MMD_PATH &&
        change.files.some((f) => f.path === METRO_SVG_PATH && f.text === null)
      )
        made.reload();
    });
    return () => {
      window.removeEventListener("message", made.receive);
      unchange();
      unhold();
      made.dispose();
      const done = release.current;
      void made.flush().finally(() => {
        unflush();
        done();
      });
    };
  }, [path]);

  useEffect(() => {
    if (readOnly !== undefined) controller.current?.reload();
  }, [readOnly]);
  useEffect(() => {
    if (theme !== undefined) controller.current?.retheme();
  }, [theme]);

  useEffect(() => {
    let waited = 0;
    const timer = setInterval(() => {
      waited += WATCH_MS;
      if (state.current.settled) {
        clearInterval(timer);
        return;
      }
      const why =
        !state.current.ready && waited >= LOAD_MS
          ? "Its page didn't load."
          : waited >= DRAW_MS
            ? "It didn't draw the map in time."
            : null;
      if (why === null) return;
      setFailure(why);
      // the map is then drawn as when the page isn't open
      release.current();
    }, WATCH_MS);
    return () => clearInterval(timer);
  }, []);

  const openCode = (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={() => {
        choosePageMode(path, "code");
        // the button goes with the map: the panel takes the focus
        document.getElementById("page-panel")?.focus();
      }}
    >
      Open Code
    </button>
  );
  const logos = drawing?.missingLogos ?? [];
  return (
    <section className="metro-editor" aria-label="Metro map">
      <div className="metro-editor-layout">
        <div className="metro-editor-main">
          {failure !== null ? (
            <div role="alert">
              <Notice tone="warning" action={openCode}>
                The map editor couldn't start. {failure} You can still edit the
                map in Code.
              </Notice>
            </div>
          ) : drawing?.error ? (
            <div role="alert">
              <Notice tone="warning" action={openCode}>
                The metro map couldn't be drawn.{" "}
                <span className="metro-error-reason">
                  {metroErrorText(drawing.error)}
                </span>
              </Notice>
            </div>
          ) : null}
          {foreign ? (
            <Notice tone="warning" icon={false}>
              docs/images/metro_map.svg wasn't made by nf-builder, so it isn't
              replaced.
            </Notice>
          ) : null}
          {logos.length > 0 && !imported ? (
            <Notice tone="warning" icon={false}>
              The map names a logo the editor doesn't have ({logos.join(", ")}),
              so its picture isn't saved.
            </Notice>
          ) : null}
          <iframe
            ref={frame}
            className="metro-frame"
            title="Metro map editor"
            src={SRC}
          />
          {imported ? (
            <p className="metro-imported-note" role="note">
              nf-builder doesn't save a picture of this map. Use Download SVG to
              keep one.
            </p>
          ) : null}
        </div>
        <MetroDifferencesPanel
          path={path}
          readOnly={readOnly}
          ready={ready && failure === null}
          refusals={refusals}
          onEdit={(edits) => controller.current?.edit(edits)}
          onSelect={(station) => controller.current?.select(station)}
        />
      </div>
    </section>
  );
}
