// How a docs editor saves (F-726, UX-83): one `createTextSync` per field, sent straight to the canvas store's `apply`,
// never through `views.send`, which flushes first and would wait for itself. A burst of typing is one undo step.
import type { EditCommand } from "@nf-builder/engine";
import { useEffect, useRef, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { markDraft } from "../code/draft-registry";
import { mergeText } from "../code/merge-text";
import {
  createTextSync,
  type SyncState,
  type TextSync,
} from "../code/text-sync";
import { docsStore } from "./docs-store";

/** Typing that pauses this long starts another undo step. */
export const BURST_MS = 2000;

const GONE = "This was removed from the project.";
const UNSAVED = "This text wasn't saved. Edit it to try again.";

// across fields and mounts, so that no two bursts share a group
let bursts = 0;

export interface DocsSync {
  readonly status: SyncState["status"];
  /** Why the text was refused. */
  readonly message: string | null;
  /** What the project holds, as far as this field knows; null before the file is read. */
  applied(): string | null;
  /** `value` is what is sent; `shown` is the field's text, kept if the engine refuses it. */
  edit(value: string, shown: string): void;
  /** The project's text before anything was typed. */
  load(text: string): void;
  /** Takes a change from elsewhere, if nothing is unsent and it is no older than what this field last applied. */
  adopt(text: string, revision: number | null): boolean;
  /** With text unsent, a change from elsewhere to a whole file: the two merged, or null. */
  merge(text: string, revision: number): string | null;
  focus(): void;
  blur(): void;
}

export function useDocsSync(options: {
  readonly draftKey: string;
  /** The field's part of the undo group. */
  readonly group: string;
  /** The project's text now; null while it isn't read. */
  readonly synced: string | null;
  readonly command: (text: string) => EditCommand;
}): DocsSync {
  const latest = useRef(options);
  latest.current = options;
  const [status, setStatus] = useState<SyncState["status"]>("idle");
  const [message, setMessage] = useState<string | null>(
    () => docsStore.getState().drafts.get(options.draftKey)?.message ?? null,
  );

  const [field] = useState(() => {
    const session = canvasStore.getState().session;
    const stale = () => canvasStore.getState().session !== session;
    const refused = docsStore.getState().drafts.has(options.draftKey);
    let sync: TextSync | null = null;
    let applied = options.synced;
    let revision = 0;
    let gone = false;
    let shown = "";
    // the text on its way, which comes back as a change of the project
    let sending: string | null = null;
    let fresh = true;
    let typedAt = 0;
    let group = 0;
    let state: SyncState["status"] = refused ? "failed" : "idle";

    const onState = (next: SyncState) => {
      if (stale()) return;
      const { draftKey } = latest.current;
      state = next.status;
      setStatus(next.status);
      if (next.status === "pending") {
        markDraft(draftKey, true);
        return;
      }
      const why = next.status === "idle" ? null : gone ? GONE : next.message;
      const { drafts, keep } = docsStore.getState();
      // it may be named back, where "removed" would be wrong: keep why the text was refused before, if it was
      keep(
        draftKey,
        why === null
          ? null
          : {
              text: shown,
              message: gone ? (drafts.get(draftKey)?.message ?? UNSAVED) : why,
            },
      );
      // what was removed or renamed can't be written, so it doesn't count as unsaved; named back, the text is there
      markDraft(draftKey, why !== null && !gone);
      setMessage(why);
    };

    const ensure = (): TextSync => {
      sync ??= createTextSync(applied ?? "", {
        onState,
        async send(text) {
          sending = text;
          const outcome = await canvasStore
            .getState()
            .apply(latest.current.command(text), session, {
              group: `docs:${latest.current.group}:${group}`,
            });
          gone = !outcome.ok && outcome.code === "not-found";
          if (outcome.ok) {
            applied = text;
            revision = outcome.revision;
          }
          return outcome;
        },
      });
      return sync;
    };

    return {
      applied: () => applied,
      edit(value: string, raw: string) {
        const now = Date.now();
        if (fresh || now - typedAt > BURST_MS) group = ++bursts;
        fresh = false;
        typedAt = now;
        shown = raw;
        ensure().edit(value);
      },
      load(text: string) {
        applied = text;
      },
      adopt(text: string, at: number | null) {
        if (state !== "idle" || text === applied) return false;
        if ((at ?? 0) < revision) return false;
        applied = text;
        fresh = true;
        ensure().reset(text);
        return true;
      },
      merge(text: string, at: number) {
        if (state === "idle" || applied === null) return null;
        if (text === applied || text === sending || at < revision) return null;
        const merged = mergeText(applied, shown, text);
        if (merged !== null) applied = text;
        return merged;
      },
      focus() {
        fresh = true;
      },
      blur() {
        fresh = true;
        void sync?.flush();
      },
      /** Registers the flush; the returned cleanup sends what is pending. */
      mount() {
        const off = canvasStore
          .getState()
          .registerFlush(() => sync?.flush() ?? Promise.resolve());
        const watch = canvasStore.subscribe(() => {
          if (stale()) sync?.dispose();
        });
        return () => {
          watch();
          if (stale()) {
            sync?.dispose();
            off();
          } else void (sync?.flush() ?? Promise.resolve()).finally(off);
        };
      },
    };
  });

  useEffect(() => field.mount(), [field]);

  return { ...field, status, message };
}
