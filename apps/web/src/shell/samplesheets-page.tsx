// The Samplesheets page (F-721, ADR 0132): the list of samplesheet schemas and the one picked, or how to add one.
import { schemaStatus } from "@nf-builder/engine";
import {
  type JSX,
  lazy,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useStore } from "zustand";
import { useWorkspace } from "../canvas/canvas-store";
import {
  type SamplesheetsState,
  type SheetSelection,
  samplesheetsStore,
  selectSheet,
  useSamplesheets,
} from "../schema/samplesheets-store";
import { SchemaPane } from "../schema/schema-pane";
import { schemaStore, useSchema } from "../schema/schema-store";
import { ErrorState, LoadingState } from "../ui/state";
import { PageModes, PagePanel } from "../views/page-panel";
import { CONFIG_MODES } from "../views/view-mode";
import { GlyphIcon } from "./icons";
import { PAGE_PATHS } from "./page-files";
import { LazyBody, PageFrame, useKeepPageFocus } from "./page-frame";
import { pageStore } from "./page-store";
import "../schema/samplesheets.css";

const SamplesheetsList = lazy(() => import("../schema/samplesheets-list"));
const SamplesheetHead = lazy(() => import("../schema/samplesheet-head"));
const forms = () => import("../schema/samplesheet-form");
const SamplesheetForm = lazy(forms);
const MissingSheet = lazy(async () => ({
  default: (await forms()).MissingSheet,
}));
const OutsideSheet = lazy(async () => ({
  default: (await forms()).OutsideSheet,
}));
const LinkDialog = lazy(() => import("../schema/link-samplesheet-dialog"));

const TITLE = "Samplesheets";

type Listing = Pick<SamplesheetsState, "view" | "overlay"> & {
  readonly chosen: string | null;
};

/** The listing with what is picked in it, as of the current revision; kept while the next one is on its way. */
function useListing(): Listing | null {
  const state = useSamplesheets((s) => s);
  const revision = useWorkspace((s) => s.summary?.revision);
  const chosen = useStore(pageStore, (s) => s.files.samplesheets);
  const held = useRef<Listing | null>(null);
  if (state.view === null) held.current = null;
  else if (state.revision === revision)
    held.current = { view: state.view, overlay: state.overlay, chosen };
  return held.current;
}

const actions = () => samplesheetsStore.getState();
const openParams = () => pageStore.getState().open("params");
const focusTitle = () => document.getElementById("page-title")?.focus();

export function SamplesheetsPage(): JSX.Element {
  useEffect(() => actions().watch(), []);
  const status = useSamplesheets((s) => s.status);
  const message = useSamplesheets((s) => s.message);
  const notice = useSamplesheets((s) => s.notice);
  const listing = useListing();
  const view = status === "failed" ? null : (listing?.view ?? null);
  const adding =
    listing !== null &&
    listing.overlay?.kind === "adding" &&
    listing.overlay.path === listing.chosen;
  const selection: SheetSelection =
    view === null || listing === null
      ? { kind: "none" }
      : selectSheet(view, listing.chosen, listing.overlay);
  const row = selection.kind === "linked" ? selection.row : null;
  const path =
    selection.kind === "unlinked" ? selection.path : (row?.path ?? null);
  const missing = row?.status === "missing";
  const hasFile = path !== null && !missing;
  const shown = hasFile && !adding ? path : null;

  // the file shown is the page's file, so that a problem in it stays on the page (ADR 0132)
  const chosen = listing?.chosen ?? null;
  useEffect(() => {
    if (!adding && path !== null && path !== chosen)
      pageStore.getState().chooseFile("samplesheets", path);
  }, [adding, path, chosen]);

  const sheet = useSchema((s) =>
    shown === null ? undefined : s.tabs[shown]?.view,
  );
  useEffect(
    () => (shown === null ? undefined : schemaStore.getState().watch(shown)),
    [shown],
  );

  /** The Link dialog: the file it links, or null to pick one; undefined when closed. */
  const [linking, setLinking] = useState<string | null | undefined>(undefined);
  const [focusParam, setFocusParam] = useState<string | null>(null);
  const focused = useCallback(() => setFocusParam(null), []);
  /** Cancel and Escape give the focus back to Add samplesheet. */
  const cancelled = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (adding || !cancelled.current) return;
    cancelled.current = false;
    addButton.current?.focus();
  }, [adding]);
  useKeepPageFocus(`${adding}:${selection.kind}:${path}:${hasFile}`);

  if (view === null)
    return (
      <PageFrame title={TITLE}>
        {status === "failed" ? (
          <ErrorState>Couldn't list the samplesheets: {message}</ErrorState>
        ) : (
          <LoadingState>Loading…</LoadingState>
        )}
      </PageFrame>
    );

  const unlink = (param: string) => actions().unlink(param);
  const form = (isAdding: boolean): JSX.Element => (
    <LazyBody>
      <SamplesheetForm
        view={view}
        adding={isAdding}
        onCreate={(param, at, columns) => actions().create(param, at, columns)}
        onUseFile={() => setLinking(null)}
        onCancel={() => {
          cancelled.current = true;
          actions().cancelAdding();
        }}
        onWorkflow={() => pageStore.getState().open("workflow")}
        onOpenParams={openParams}
      />
    </LazyBody>
  );

  let body: ReactNode;
  if (adding) body = <div className="sheet-scroll">{form(true)}</div>;
  else if (row !== null && (missing || path === null))
    body = (
      <div className="sheet-scroll">
        <LazyBody key={row.param}>
          {path === null ? (
            <OutsideSheet
              row={row}
              onUnlink={(p) => void unlink(p).then(focusTitle)}
            />
          ) : (
            <MissingSheet
              view={view}
              row={row}
              path={path}
              onCreate={(param, at, columns) =>
                actions().create(param, at, columns)
              }
              onUnlink={(p) => void unlink(p).then(focusTitle)}
            />
          )}
        </LazyBody>
      </div>
    );
  else if (path !== null) {
    const head = (
      <LazyBody>
        <SamplesheetHead
          view={view}
          row={row}
          path={path}
          onLink={(param, from) => void actions().link(param, path, from)}
          onUnlink={unlink}
          onOpenParams={openParams}
        />
      </LazyBody>
    );
    // the engine has a form for a listed schema and for the default file only
    const viewable =
      view.files.some((f) => f.path === path) &&
      (row !== null ||
        path === PAGE_PATHS.samplesheets ||
        view.unlinked.some((u) => u.path === path));
    body = (
      <PagePanel
        path={path}
        modes={CONFIG_MODES}
        visual={
          viewable ? (
            <SchemaPane path={path} head={head} />
          ) : (
            <section
              className="schema-pane"
              aria-label={`Schema form of ${path}`}
            >
              {head}
              <p className="sheet-banner" role="note">
                This file isn't a samplesheet schema. Fix it in Code.
              </p>
            </section>
          )
        }
      />
    );
  }

  const none = selection.kind === "none";
  const unreadable = view.schema === "unreadable";
  const badge = adding
    ? undefined
    : none
      ? unreadable
        ? undefined
        : ({ tone: "neutral", text: "None" } as const)
      : missing
        ? ({ tone: "warning", text: "File missing" } as const)
        : path === null
          ? ({ tone: "warning", text: "Outside the project" } as const)
          : sheet == null
            ? undefined
            : schemaStatus(sheet);
  const listed = view.linked.length > 0 || view.unlinked.length > 0;

  return (
    <PageFrame
      title={TITLE}
      path={adding ? undefined : (path ?? undefined)}
      badge={badge}
      actions={
        none || adding ? undefined : (
          <>
            <button
              ref={addButton}
              type="button"
              className="btn btn-secondary"
              onClick={() => actions().startAdding()}
            >
              <GlyphIcon name="plus" />
              Add samplesheet
            </button>
            {shown === null ? null : (
              <PageModes path={shown} modes={CONFIG_MODES} />
            )}
          </>
        )
      }
      layout={none && !adding ? "column" : "fill"}
    >
      <p className="visually-hidden" role="status">
        {notice}
      </p>
      {none && !adding ? (
        unreadable ? (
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
                onClick={openParams}
              >
                Open Params
              </button>
            </div>
          </div>
        ) : (
          form(false)
        )
      ) : (
        <>
          {listed ? (
            <LazyBody>
              <SamplesheetsList
                view={view}
                selection={adding ? null : selection}
                focusParam={focusParam}
                onFocused={focused}
                onRow={(r) => actions().chooseRow(r)}
                onFile={(p) => actions().chooseUnlinked(p)}
                onLink={setLinking}
              />
            </LazyBody>
          ) : null}
          {body}
        </>
      )}
      {linking === undefined ? null : (
        <LazyBody>
          <LinkDialog
            view={view}
            path={linking}
            onLink={async (param, at) => {
              const outcome = await actions().link(param, at);
              // the new row takes the focus
              if (outcome?.ok) setFocusParam(param);
              return outcome;
            }}
            onClose={() => setLinking(undefined)}
          />
        </LazyBody>
      )}
    </PageFrame>
  );
}
