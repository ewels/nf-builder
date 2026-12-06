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

/** "Opened 2 days ago · 14 files"; the count is left out while it is unknown. */
export function projectLine(
  meta: ProjectMeta,
  files: number | undefined,
  now: Date,
): string {
  const opened = formatOpened(meta.openedAt, now);
  return files === undefined
    ? opened
    : `${opened} · ${files} ${files === 1 ? "file" : "files"}`;
}
