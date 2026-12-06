// The metro map tab's drawing (F-716, FI-55, UX-27): the stored SVG as an image, or why there is none. Presentational
// apart from reading the metro store (AR-31); the SVG text becomes a `blob:` URL (ADR 0059).
import { METRO_SVG_PATH, readMetroHeader } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { downloadBytes } from "../project/download";
import { useProjects } from "../project/project-store";
import { useReadOnly } from "../read-only/read-only-store";
import { ActionIcon } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import { Notice } from "../ui/notice";
import { EmptyState, ErrorState } from "../ui/state";
import { MetroDrawing } from "./metro-drawing";
import { type MetroStatus, useMetro } from "./metro-store";
import { useMetroOutOfDate } from "./out-of-date";
import { useSvgUrl } from "./use-svg-url";
import { METRO_ZOOMS, zoomStep } from "./zoom";
import "./metro.css";

export interface MetroPaneViewProps {
  readonly svgUrl: string | null;
  readonly status: MetroStatus;
  readonly message: string | null;
  readonly stations: number;
  /** The `.mmd` is one nf-builder made (it has the marker line). */
  readonly marked: boolean;
  /** The SVG at the metro path isn't the builder's own. */
  readonly foreign: boolean;
  /** Edited by hand and the entry workflow changed since: the banner and Regenerate… show. */
  readonly outOfDate: boolean;
  readonly readOnly: boolean;
  readonly onRegenerate: () => void;
  readonly onDownload: () => void;
}

export function MetroPaneView(p: MetroPaneViewProps): JSX.Element {
  const busy = p.status === "loading" || p.status === "rendering";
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
            <Notice
              tone="warning"
              icon={false}
              action={
                p.readOnly ? undefined : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={p.onRegenerate}
                  >
                    Regenerate…
                  </button>
                )
              }
            >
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
      <div className="metro-stage">
        {busy ? (
          <MetroDrawing firstRun={p.status === "loading"} />
        ) : p.status === "error" ? (
          <ErrorState>{`The metro map couldn't be drawn. ${p.message ?? ""}`}</ErrorState>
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
        ) : !p.marked ? (
          <EmptyState title="No map to draw">
            This map wasn't made by nf-builder, so it isn't drawn here.
          </EmptyState>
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
        <div className="metro-toolbar" role="toolbar" aria-label="Map view">
          <IconButton
            size="sm"
            variant="outline"
            label="Zoom out"
            icon={<ActionIcon name="minus" />}
            disabled={zoom <= (METRO_ZOOMS[0] ?? 1)}
            onClick={() => setZoom((z) => zoomStep(z, -1))}
          />
          <IconButton
            size="sm"
            variant="outline"
            label="Zoom in"
            icon={<ActionIcon name="plus" />}
            disabled={zoom >= (METRO_ZOOMS[METRO_ZOOMS.length - 1] ?? 1)}
            onClick={() => setZoom((z) => zoomStep(z, 1))}
          />
          <IconButton
            size="sm"
            variant="outline"
            label="Download SVG"
            icon={<ActionIcon name="download" />}
            onClick={p.onDownload}
          />
        </div>
      ) : null}
    </section>
  );
}

export function MetroPane({ path }: { readonly path: string }): JSX.Element {
  const files = useMetro((s) => s.files);
  const stations = useMetro((s) => s.stations);
  const status = useMetro((s) => s.status);
  const message = useMetro((s) => s.message);
  const foreign = useMetro((s) => s.foreignSvg);
  const svgUrl = useSvgUrl(files?.svg ?? null);
  const outOfDate = useMetroOutOfDate();
  const readOnly = useReadOnly();
  const showDialog = useProjects((s) => s.showDialog);
  const svg = files?.svg ?? null;
  return (
    <div data-metro-path={path} className="metro-pane-host">
      <MetroPaneView
        svgUrl={svgUrl}
        status={status}
        message={message}
        stations={stations}
        marked={files?.mmd == null || readMetroHeader(files.mmd) !== null}
        foreign={foreign}
        outOfDate={outOfDate}
        readOnly={readOnly}
        onRegenerate={() => showDialog({ kind: "regenerate-metro" })}
        onDownload={() => {
          if (svg === null) return;
          downloadBytes(
            new TextEncoder().encode(svg),
            METRO_SVG_PATH.slice(METRO_SVG_PATH.lastIndexOf("/") + 1),
            document,
            (fn, ms) => {
              setTimeout(fn, ms);
            },
            "image/svg+xml",
          );
        }}
      />
    </div>
  );
}
