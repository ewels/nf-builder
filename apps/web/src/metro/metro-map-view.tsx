// The metro map in the entry workflow's details (F-607, FI-55): the rendered SVG as an image, or the `.mmd` text with the
// progress or the reason while there is no SVG. Presentational apart from reading the two files (AR-31); the SVG text
// becomes a `blob:` URL that is revoked when it goes (ADR 0059).
import { METRO_MMD_PATH, METRO_SVG_PATH } from "@nf-builder/engine";
import { type JSX, useEffect, useState } from "react";
import { getEngine } from "../engine/engine-client";
import { hasStations, useMetro } from "./metro-store";

type Read = (path: string) => Promise<string | null>;

interface Files {
  readonly mmd: string | null;
  readonly svg: string | null;
}

export function MetroMapView({
  revision,
  read = (path) => getEngine().readFile(path),
  status: given,
  message: givenMessage,
}: {
  /** The project's revision: the files are read again when it changes. */
  readonly revision: number;
  readonly read?: Read;
  /** Test seam: the drawing state; default: the metro store's. */
  readonly status?: "idle" | "loading" | "rendering" | "error";
  readonly message?: string | null;
}): JSX.Element | null {
  const stored = useMetro((s) => s.status);
  const storedMessage = useMetro((s) => s.message);
  const status = given ?? stored;
  const message = givenMessage === undefined ? storedMessage : givenMessage;
  const [files, setFiles] = useState<Files | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  // `status` moves on when a render finishes, and the SVG has then been written
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision and status are the triggers
  useEffect(() => {
    let live = true;
    Promise.all([read(METRO_MMD_PATH), read(METRO_SVG_PATH)]).then(
      ([mmd, svg]) => live && setFiles({ mmd, svg }),
      () => live && setFiles({ mmd: null, svg: null }),
    );
    return () => {
      live = false;
    };
  }, [revision, status]);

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
      ) : hasStations(files.mmd) ? (
        <pre className="metro-map-source">{files.mmd}</pre>
      ) : (
        <p className="details-note">
          Add a process to the entry workflow to draw the metro map.
        </p>
      )}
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
