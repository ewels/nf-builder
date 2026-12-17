// The commit message the push dialog starts with (F-409, UX-63). The user edits the subject (required, trimmed) and the extended description (optional) in two fields.
import { type ChangeList, changeCount } from "@nf-builder/sources";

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
  const counted = changeCount(changes);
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

/** Splits a message into its first line and the text after the blank line that follows it. */
export function splitCommitMessage(text: string): {
  readonly subject: string;
  readonly description: string;
} {
  const newline = text.indexOf("\n");
  if (newline === -1) return { subject: text, description: "" };
  return {
    subject: text.slice(0, newline),
    description: text.slice(newline + 1).replace(/^\s*\n/, ""),
  };
}

/** The commit's message: the subject alone, or the subject, a blank line and the description when there is one. The description keeps its indentation: only leading and trailing blank lines and trailing whitespace go. */
export function joinCommitMessage(
  subject: string,
  description: string,
): string {
  const body = description.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
  return body === "" ? subject.trim() : `${subject.trim()}\n\n${body}`;
}

/** The subject a project created with a new repository starts its first commit with (F-413). */
export const createdCommitSubject = (projectName: string): string =>
  `Create ${projectName} with nf-builder`;
