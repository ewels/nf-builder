// The metro map's drawing (F-716, F-720, FI-55, UX-27): the stored SVG as an image, or why there is none, with its zoom
// card and where the map comes from. Presentational apart from reading the metro store (AR-31); the SVG text becomes a
// `blob:` URL (ADR 0059).
import { METRO_MMD_PATH } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { ActionIcon } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import { Notice } from "../ui/notice";
import { EmptyState, ErrorState } from "../ui/state";
import { choosePageMode } from "../views/page-modes";
import { metroErrorText } from "./error-text";
import { MetroDrawing } from "./metro-drawing";
import { METRO_COPY } from "./metro-state";
import { type MetroStatus, useMetro } from "./metro-store";
import { useMetroOutOfDate } from "./out-of-date";
import { useShownMap } from "./shown-map";
import { useSvgUrl } from "./use-svg-url";
import { zoomStep } from "./zoom";
import "./metro.css";

export interface MetroPaneViewProps {
  readonly svgUrl: string | null;
  readonly status: MetroStatus;
  readonly message: string | null;
  readonly stations: number;
  /** The SVG at the metro path isn't the builder's own. */
  readonly foreign: boolean;
  /** Edited by hand and the entry workflow changed since: the banner shows. */
  readonly outOfDate: boolean;
  /** Where the map comes from; null until the file is read. */
  readonly note: string | null;
  /** Shows the file's code, from the error state. */
  readonly onOpenCode: () => void;
}

export function MetroPaneView(p: MetroPaneViewProps): JSX.Element {
  // an earlier drawing stays while it is redrawn, also by a cold renderer (F-723); only a first one has the spinner alone
  const drawing = p.status === "loading" || p.status === "rendering";
  const redraws = drawing && p.svgUrl !== null;
  const busy = drawing && !redraws;
  const [zoom, setZoom] = useState(1);
  const shown = !busy && p.status !== "error" && p.svgUrl !== null;
  return (
    <section
      className="metro-pane"
      aria-label="Metro map"
      data-metro-status={p.status}
    >
      {p.outOfDate || p.foreign ? (
        <div className="metro-banner">
          {p.outOfDate ? (
            <Notice tone="warning" icon={false}>
              The entry workflow changed since this map was drawn.
            </Notice>
          ) : null}
          {p.foreign ? (
            <Notice tone="warning" icon={false}>
              docs/images/metro_map.svg wasn't made by nf-builder, so it isn't
              replaced.
            </Notice>
          ) : null}
        </div>
      ) : null}
      <div
        className="metro-stage"
        data-banner={p.outOfDate || p.foreign ? "true" : undefined}
        aria-busy={redraws ? true : undefined}
      >
        {busy ? (
          <MetroDrawing firstRun={p.status === "loading"} />
        ) : p.status === "error" ? (
          <ErrorState
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={p.onOpenCode}
              >
                Open Code
              </button>
            }
          >
            The metro map couldn't be drawn.{" "}
            <span className="metro-error-reason">
              {metroErrorText(p.message ?? "")}
            </span>
          </ErrorState>
        ) : p.svgUrl !== null ? (
          <div
            className="metro-zoom"
            style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
          >
            <img
              className="metro-map-image"
              src={p.svgUrl}
              alt="Metro map of the pipeline"
            />
          </div>
        ) : p.stations === 0 ? (
          <EmptyState title="No map to draw">
            Add a process to the entry workflow to draw the metro map.
          </EmptyState>
        ) : (
          <EmptyState title="No map drawn yet">
            The metro map hasn't been drawn yet.
          </EmptyState>
        )}
      </div>
      {shown ? (
        <div className="metro-redraw" role="status">
          {redraws ? "Drawing the metro map…" : null}
        </div>
      ) : null}
      <div className="metro-footer">
        {shown ? (
          <div className="metro-toolbar" role="toolbar" aria-label="Map view">
            <IconButton
              size="sm"
              label="Zoom out"
              icon={<ActionIcon name="minus" />}
              disabled={zoomStep(zoom, -1) === zoom}
              onClick={() => setZoom((z) => zoomStep(z, -1))}
            />
            <span className="metro-zoom-level">{zoom * 100}%</span>
            <IconButton
              size="sm"
              label="Zoom in"
              icon={<ActionIcon name="plus" />}
              disabled={zoomStep(zoom, 1) === zoom}
              onClick={() => setZoom((z) => zoomStep(z, 1))}
            />
            <IconButton
              size="sm"
              label="Fit map"
              icon={<ActionIcon name="fit" />}
              onClick={() => setZoom(1)}
            />
          </div>
        ) : null}
        <div className="metro-note">
          {p.note === null ? null : <p>{p.note}</p>}
          <a
            href="https://github.com/seqeralabs/nf-metro"
            target="_blank"
            rel="noopener noreferrer"
          >
            About nf-metro
          </a>
        </div>
      </div>
    </section>
  );
}

export function MetroPane({ path }: { readonly path: string }): JSX.Element {
  const stations = useMetro((s) => s.stations);
  const outOfDate = useMetroOutOfDate();
  const map = useShownMap(path);
  const svgUrl = useSvgUrl(map.svg);
  const main = path === METRO_MMD_PATH;
  return (
    <MetroPaneView
      svgUrl={svgUrl}
      status={map.status}
      message={map.message}
      stations={map.inMemory ? 1 : stations}
      foreign={map.foreign && map.state !== "imported"}
      outOfDate={main && outOfDate}
      // an imported map's note is in the bar under it (F-724)
      note={
        map.state === null || map.state === "imported"
          ? null
          : METRO_COPY[map.state]
      }
      onOpenCode={() => {
        choosePageMode(path, "code");
        // the button goes with the map: the panel takes the focus
        document.getElementById("page-panel")?.focus();
      }}
    />
  );
}
