// Which Code view paths hold text the project doesn't have yet (a draft that doesn't parse, ADR 0048, or an edit not
// yet sent). No editor imports, so the eager shell can read it without loading Monaco (QA-01). IO-01.
const open = new Set<string>();
const listeners = new Set<() => void>();
let count = 0;

function publish(): void {
  if (open.size === count) return;
  count = open.size;
  for (const l of listeners) l();
}

/** Marks or clears `path`. */
export function markDraft(path: string, unsaved: boolean): void {
  if (unsaved) open.add(path);
  else open.delete(path);
  publish();
}

/** Forgets the drafts of `path` and, when it is a folder, of the files under it: they were deleted or renamed. */
export function forgetDrafts(path: string): void {
  for (const p of [...open])
    if (p === path || p.startsWith(`${path}/`)) open.delete(p);
  publish();
}

/** Forgets every draft, when another project opens and the models are dropped. */
export function clearDrafts(): void {
  open.clear();
  publish();
}

export function draftCount(): number {
  return count;
}

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
