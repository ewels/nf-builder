// The storage banner (F-202, IO-03, ADR 0044, ADR 0103): shown under the header when the browser refused persistent
// storage or the quota is nearly used. It never blocks anything; it offers a backup and can be dismissed for the life of
// the page.
import type { JSX } from "react";
import { IconButton } from "../ui/icon-button";
import { type StorageUsage, storageWarningText } from "./storage-health";

const PERSISTENCE_TEXT =
  "This browser may clear these projects when it needs space.";

interface StorageBannerProps {
  readonly usage: StorageUsage | null;
  /** True when the browser refused persistent storage. */
  readonly persistenceRefused: boolean;
  /** The app runs in a frame: its projects are separate from those of its own tab. */
  readonly framed: boolean;
  /** Opens the Export all projects dialog; null where nothing can be exported (read-only). */
  readonly onBackUp: (() => void) | null;
  readonly onDismiss: () => void;
}

export function StorageBanner({
  usage,
  persistenceRefused,
  framed,
  onBackUp,
  onDismiss,
}: StorageBannerProps): JSX.Element | null {
  if (usage === null && !persistenceRefused) return null;
  return (
    <section className="storage-banner" aria-label="Storage">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.5" />
      </svg>
      <div className="storage-banner-text">
        {usage === null ? null : (
          <p className="storage-warning" role="alert">
            {storageWarningText(usage)}
          </p>
        )}
        {persistenceRefused ? (
          <p className="storage-note">
            {PERSISTENCE_TEXT}
            {framed
              ? " Projects here are kept separate from nf-builder opened in its own tab."
              : ""}{" "}
            Export a backup to keep them safe.
          </p>
        ) : null}
      </div>
      {onBackUp === null ? null : (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onBackUp}
        >
          Back up all projects
        </button>
      )}
      <IconButton
        size="sm"
        label="Hide storage notice"
        icon={
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        }
        onClick={onDismiss}
      />
    </section>
  );
}
