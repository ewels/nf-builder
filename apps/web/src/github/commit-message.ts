// The commit message the push dialog starts with (F-409, UX-63). The user can edit it; it is required and trimmed.
import type { ChangeList } from "@nf-builder/sources";

const CAP = 20;
const LAYOUT = "Layout: canvas positions";

const group = (label: string, paths: readonly string[]): string | null => {
  if (paths.length === 0) return null;
  const shown = paths.slice(0, CAP).join(", ");
  const more = paths.length - CAP;
  return `${label}: ${shown}${more > 0 ? ` and ${more} more` : ""}`;
};

/** One change: "Update main.nf", "Add docs/usage.md" or "Delete old.nf". Several: "Update 4 files", then a list per group. */
export function defaultCommitMessage(changes: ChangeList): string {
  const counted =
    changes.added.length + changes.modified.length + changes.deleted.length;
  const layout = changes.managed.length > 0 ? LAYOUT : null;
  if (counted === 0) return "Update canvas layout";
  let subject: string;
  let lines: (string | null)[] = [];
  if (counted === 1) {
    const [added] = changes.added;
    const [modified] = changes.modified;
    const [deleted] = changes.deleted;
    subject =
      added !== undefined
        ? `Add ${added}`
        : modified !== undefined
          ? `Update ${modified}`
          : `Delete ${deleted}`;
  } else {
    subject = `Update ${counted} files`;
    lines = [
      group("Added", changes.added),
      group("Modified", changes.modified),
      group("Deleted", changes.deleted),
    ];
  }
  const rest = [...lines, layout].filter((l): l is string => l !== null);
  return rest.length === 0 ? subject : `${subject}\n\n${rest.join("\n")}`;
}
