import {
  canUpdate,
  type RegistryStatus,
  upstreamUrl,
} from "@nf-builder/engine";
import type { JSX } from "react";

/** The one line about which release a folder is, and what the snapshot knows of the module (UX-32). */
export function versionText(status: RegistryStatus): string {
  if (status.version !== null) return `Version ${status.version}`;
  return status.tracked
    ? "Unknown version"
    : "Unknown version (no .module-info)";
}

/** Why the snapshot has nothing to compare with, or null (UX-32). */
function snapshotNote(status: RegistryStatus): string | null {
  switch (status.snapshot) {
    case "missing":
      return "Not in the registry snapshot";
    case "live-only":
      return "Only in the live registry";
    case "unavailable":
      return "Registry snapshot unavailable";
    case "ok":
      return null;
  }
}

/**
 * What the details pane says about a registry module (F-506, UX-32, FI-22): the release the folder is, whether it was
 * changed here, whether a newer release exists, a link to the registry page and, where editing is offered, Make local
 * copy. `status` is "loading" while it is worked out and null when the engine can't say. Presentational.
 */
export function RegistryDetailsView({
  module,
  status,
  readOnly,
  onLocalCopy,
  onUpdate,
  copyBlock = null,
}: {
  /** The reference, such as `nf-core/fastqc`. */
  readonly module: string;
  readonly status: RegistryStatus | "loading" | null;
  /** Below 1024 px (F-703): no Make local copy. */
  readonly readOnly: boolean;
  /** Left out for a module nested in another, which can't be copied alone. */
  readonly onLocalCopy?: () => void;
  /** Left out for a module nested in another, which is updated with it (F-507). */
  readonly onUpdate?: () => void;
  /** Why Make local copy is unavailable (the engine says: another registry module includes this one). */
  readonly copyBlock?: string | null;
}): JSX.Element {
  const ready = status !== "loading" && status !== null ? status : null;
  const note = ready === null ? null : snapshotNote(ready);
  return (
    <section className="details-section" data-registry-module={module}>
      <h4>Registry module</h4>
      <p className="details-registry-module">{module}</p>
      <p className="details-registry-version" role="status">
        {status === "loading"
          ? "Checking version…"
          : ready === null
            ? "Unknown version"
            : versionText(ready)}
      </p>
      {ready?.modified ? (
        <p className="details-note">Modified locally</p>
      ) : null}
      {ready?.update ? (
        <p className="details-note">Update available: {ready.update}</p>
      ) : null}
      {ready?.updateBlock ? (
        <p className="details-note">{ready.updateBlock}</p>
      ) : null}
      {note === null ? null : <p className="details-note">{note}</p>}
      <p>
        <a
          className="details-registry-link"
          href={ready?.upstream ?? upstreamUrl(module)}
          target="_blank"
          rel="noopener noreferrer"
        >
          View on the registry
        </a>
      </p>
      {readOnly || onLocalCopy === undefined || copyBlock === null ? null : (
        <p className="details-note">{copyBlock}</p>
      )}
      {ready !== null &&
      ready.update !== null &&
      canUpdate(ready) &&
      !readOnly &&
      onUpdate !== undefined ? (
        <button
          type="button"
          className="details-action"
          data-action="update-registry-module"
          onClick={onUpdate}
        >
          Update to {ready.update}
        </button>
      ) : null}
      {readOnly || onLocalCopy === undefined ? null : (
        <button
          type="button"
          className="details-action"
          data-action="make-local-copy"
          disabled={copyBlock !== null}
          title={
            copyBlock ??
            `Copy ${module} into modules/local/ so it can be edited`
          }
          onClick={copyBlock === null ? onLocalCopy : undefined}
        >
          Make local copy
        </button>
      )}
    </section>
  );
}
