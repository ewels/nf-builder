// The Docs site page's store (F-726, AR-30): the engine's `docsView`, pulled once per revision, where the page is, and
// the texts the engine refused. It holds descriptions only, never a file's text: the mounted file editor holds that.
import type { DocsTarget, DocsView } from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { markDraft } from "../code/draft-registry";
import { getEngine } from "../engine/engine-client";
import { createRevisionViews } from "../workspace/revision-views";
import type { PageEngineApi } from "../workspace/types";

export type DocsNav =
  | {
      readonly page:
        | "overview"
        | "parameters"
        | "usage"
        | "output"
        | "publishing";
    }
  | {
      readonly page: "workflows" | "processes" | "functions";
      /** The declaration picked in the list; null for the top of the section. */
      readonly item: string | null;
    };

/** What the code beside the preview shows (UX-85). */
export interface DocsSpot {
  /** The editor that asked, so it can move the highlight as its text does; null for a link. */
  readonly key: string | null;
  readonly path: string;
  readonly range: { readonly start: number; readonly end: number } | null;
}

export interface DocsDraft {
  readonly text: string;
  readonly message: string;
}

export interface DocsState {
  readonly result: DocsView | null | "refused";
  /** The revision `result` was made at. */
  readonly revision: number | null;
  readonly message: string | null;
  /** Kept while the project is open. */
  readonly nav: DocsNav;
  /** The place of the field last used; null for the shown section's file. */
  readonly at: DocsSpot | null;
  /** Refused texts, by draft key: `<file path>/#<field key>`, so `forgetDrafts(path)` drops the mark with the file. */
  readonly drafts: ReadonlyMap<string, DocsDraft>;
  /** Keeps the view up to date until the returned release is called. */
  watch(): () => void;
  go(nav: DocsNav): void;
  show(at: DocsSpot): void;
  keep(key: string, draft: DocsDraft | null): void;
}

/** One name per thing that can be edited. */
export function targetKey(target: DocsTarget): string {
  switch (target.kind) {
    case "schema":
      return `schema/${target.field}`;
    case "group":
      return `group/${target.key}/${target.field}`;
    case "param":
      return `param/${target.group ?? ""}/${target.name}/${target.field}`;
    case "declaration": {
      const { field } = target;
      const name = field.kind === "description" ? "" : (field.name ?? "");
      return `${target.declaration}/${target.path}/${target.name ?? ""}/${field.kind}/${name}`;
    }
  }
}

const EMPTY = {
  result: null,
  revision: null,
  message: null,
  nav: { page: "overview" },
  at: null,
  drafts: new Map<string, DocsDraft>(),
} as const;

/** The view is of the whole project, so it has one key. */
const VIEW = "docs";

export function createDocsStore(options: {
  engine: () => PageEngineApi;
  workspace: StoreApi<WorkspaceState & WorkspaceActions>;
  schedule?: (fn: () => void) => void;
}): StoreApi<DocsState> {
  const { engine, workspace } = options;
  return createStore<DocsState>()((set, get) => {
    const views = createRevisionViews<DocsView>({
      workspace,
      schedule: options.schedule,
      revisionOf: () => get().revision,
      load: () => engine().docsView(),
      update: (_, patch) => {
        if (patch.status === "ready")
          set({
            result: patch.view ?? null,
            revision: patch.revision ?? null,
            message: null,
          });
        else if (patch.status === "failed")
          set({ result: "refused", message: patch.message ?? null });
      },
      reset: () => {
        for (const key of get().drafts.keys()) markDraft(key, false);
        set(EMPTY);
      },
    });
    return {
      ...EMPTY,
      watch: () => views.watch(VIEW),
      go: (nav) => set({ nav, at: null }),
      show(at) {
        const now = get().at;
        if (
          now?.key === at.key &&
          now.path === at.path &&
          now.range?.start === at.range?.start &&
          now.range?.end === at.range?.end
        )
          return;
        set({ at });
      },
      keep(key, draft) {
        if (draft === null && !get().drafts.has(key)) return;
        const drafts = new Map(get().drafts);
        if (draft === null) drafts.delete(key);
        else drafts.set(key, draft);
        set({ drafts });
      },
    };
  });
}

export const docsStore = createDocsStore({
  engine: getEngine,
  workspace: canvasStore,
});

export function useDocs<T>(selector: (state: DocsState) => T): T {
  return useStore(docsStore, selector);
}
