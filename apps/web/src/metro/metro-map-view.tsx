// The metro map in the entry workflow's details (F-607, FI-55): the rendered SVG as an image, or the `.mmd` text with the
// progress or the reason while there is no SVG. Presentational apart from reading the two files (AR-31); the SVG text
// becomes a `blob:` URL that is revoked when it goes (ADR 0059).
import { type JSX, useEffect, useState } from "react";
import { type MetroFiles, useMetro } from "./metro-store";

export function MetroMapView({
  files: givenFiles,
  stations: givenStations,
  foreignSvg: givenForeign,
  status: given,
  message: givenMessage,
}: {
  /** Test seams: the files, the station count and the drawing state; default: the metro store's. */
  readonly files?: MetroFiles | null;
  readonly stations?: number;
  readonly foreignSvg?: boolean;
  readonly status?: "idle" | "loading" | "rendering" | "error";
  readonly message?: string | null;
}): JSX.Element | null {
  const storedFiles = useMetro((s) => s.files);
  const storedStations = useMetro((s) => s.stations);
  const stored = useMetro((s) => s.status);
  const storedMessage = useMetro((s) => s.message);
  const files = givenFiles === undefined ? storedFiles : givenFiles;
  const stations = givenStations ?? storedStations;
  const storedForeign = useMetro((s) => s.foreignSvg);
  const foreign = givenForeign ?? storedForeign;
  const status = given ?? stored;
  const message = givenMessage === undefined ? storedMessage : givenMessage;
  const [url, setUrl] = useState<string | null>(null);

  const svg = files?.svg ?? null;
  useEffect(() => {
    if (svg === null) {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(
      new Blob([svg], { type: "image/svg+xml" }),
    );
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [svg]);

  if (files === null || files.mmd === null) return null;
  const busy = status === "loading" || status === "rendering";
  return (
    <section className="details-section metro-map" data-metro-status={status}>
      <h4>Metro map</h4>
      {url !== null ? (
        <img
          className="metro-map-image"
          src={url}
          alt="Metro map of the pipeline"
        />
      ) : stations > 0 ? (
        <pre className="metro-map-source">{files.mmd}</pre>
      ) : (
        <p className="details-note">
          Add a process to the entry workflow to draw the metro map.
        </p>
      )}
      {foreign ? (
        <p className="details-note" role="status">
          docs/images/metro_map.svg wasn't made by nf-builder, so it isn't
          replaced.
        </p>
      ) : null}
      {busy ? (
        <p className="details-note" role="status">
          {message ?? "Drawing the metro map…"}
        </p>
      ) : null}
      {status === "error" ? (
        <p className="details-note" role="alert">
          {`The metro map couldn't be drawn. ${message ?? ""}`}
        </p>
      ) : null}
    </section>
  );
}
