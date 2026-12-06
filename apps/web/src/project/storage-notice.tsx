import { type JSX, useState } from "react";
import { isFramed } from "./project-status";
import { useProjects } from "./project-store";
import { StorageBanner } from "./storage-banner";

/** The storage banner, connected: dismissed for the life of the page, with no stored key (ADR 0103). */
export function StorageNotice({
  readOnly,
}: {
  readonly readOnly: boolean;
}): JSX.Element | null {
  const usage = useProjects((s) => s.storageWarning);
  const persisted = useProjects((s) => s.persisted);
  const showDialog = useProjects((s) => s.showDialog);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <StorageBanner
      usage={usage}
      persistenceRefused={persisted === false}
      framed={isFramed()}
      onBackUp={readOnly ? null : () => showDialog({ kind: "export-all" })}
      onDismiss={() => setDismissed(true)}
    />
  );
}
