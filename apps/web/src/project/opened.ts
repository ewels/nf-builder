// How the welcome page words a project row (F-714, UX-60): when it was last opened and how many files it has.
import { formatAge } from "../registry/age";
import type { ProjectMeta } from "../workspace/types";

const DAY = 24 * 60 * 60 * 1000;

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "Opened 10 minutes ago", "Opened yesterday"; from seven days on "Opened 2 Dec 2026" (en-GB, local time zone). */
export function formatOpened(openedAt: number, now: Date): string {
  if (now.getTime() - openedAt < 7 * DAY)
    return `Opened ${formatAge(new Date(openedAt).toISOString(), now)}`;
  return `Opened ${date.format(new Date(openedAt))}`;
}

/**
 * "Opened 2 days ago · 14 files · 2 changes" (F-714, F-410): each count is left out while it is unknown; the change count is
 * given only for a GitHub-linked project that has a baseline ("no changes" when none).
 */
export function projectLine(
  meta: ProjectMeta,
  files: number | undefined,
  now: Date,
  changes?: number | null,
): string {
  const parts = [formatOpened(meta.openedAt, now)];
  if (files !== undefined)
    parts.push(`${files} ${files === 1 ? "file" : "files"}`);
  if (changes !== undefined && changes !== null)
    parts.push(
      changes === 0
        ? "no changes"
        : `${changes} ${changes === 1 ? "change" : "changes"}`,
    );
  return parts.join(" · ");
}
