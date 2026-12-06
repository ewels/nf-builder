// The metro map tab's drawing (F-716, FI-55, UX-27): the stored SVG as an image, or why there is none. Presentational
// apart from reading the metro store (AR-31); the SVG text becomes a `blob:` URL (ADR 0059).
import { readMetroHeader } from "@nf-builder/engine";
import type { JSX } from "react";
import { Notice } from "../ui/notice";
import { EmptyState, ErrorState } from "../ui/state";
import { MetroDrawing } from "./metro-drawing";
import { type MetroStatus, useMetro } from "./metro-store";
import { useSvgUrl } from "./use-svg-url";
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
}

export function MetroPaneView(p: MetroPaneViewProps): JSX.Element {
  const busy = p.status === "loading" || p.status === "rendering";
  return (
    <section
      className="metro-pane"
      aria-label="Metro map"
      data-metro-status={p.status}
    >
      {p.foreign ? (
        <div className="metro-banner">
          <Notice tone="warning">
            docs/images/metro_map.svg wasn't made by nf-builder, so it isn't
            replaced.
          </Notice>
        </div>
      ) : null}
      <div className="metro-stage">
        {busy ? (
          <MetroDrawing firstRun={p.status === "loading"} />
        ) : p.status === "error" ? (
          <ErrorState>{`The metro map couldn't be drawn. ${p.message ?? ""}`}</ErrorState>
        ) : p.svgUrl !== null ? (
          <img
            className="metro-map-image"
            src={p.svgUrl}
            alt="Metro map of the pipeline"
          />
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
  return (
    <div data-metro-path={path} className="metro-pane-host">
      <MetroPaneView
        svgUrl={svgUrl}
        status={status}
        message={message}
        stations={stations}
        marked={files?.mmd == null || readMetroHeader(files.mmd) !== null}
        foreign={foreign}
      />
    </div>
  );
}
