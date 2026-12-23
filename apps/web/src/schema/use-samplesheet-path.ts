// Which samplesheet schema the Samplesheets page shows (F-720, ADR 0132). The engine says what is one; this only picks.
import { schemaSwitch } from "@nf-builder/engine";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { PAGE_PATHS } from "../shell/page-files";
import { pageStore } from "../shell/page-store";
import { schemaStore, useSchema } from "./schema-store";

export type SamplesheetTarget =
  | { readonly status: "loading" | "none" | "unreadable" }
  | {
      readonly status: "missing";
      readonly path: string;
      readonly param: string | null;
    }
  | { readonly status: "ready"; readonly path: string };

async function isSheet(path: string): Promise<boolean> {
  try {
    const answer = await getEngine().schemaKind(path);
    return "kind" in answer && answer.kind === "rows";
  } catch {
    return false;
  }
}

/**
 * The page's file, first match: the one opened or shown before, while it is still a samplesheet schema; the one a
 * parameter links (missing when it isn't in the project); `assets/schema_input.json`. The one shown is recorded as the
 * page's file, so that a problem in it stays on the page. With none of these, a parameter schema that can't be read is
 * `unreadable`, not `none`.
 */
export function useSamplesheetTarget(): SamplesheetTarget {
  const revision = useWorkspace((s) => s.summary?.revision);
  const files = useWorkspace((s) => s.summary?.files);
  const chosen = useStore(pageStore, (s) => s.files.samplesheets);
  const params = useSchema((s) => s.tabs[PAGE_PATHS.params]);
  const [target, setTarget] = useState<SamplesheetTarget>({
    status: "loading",
  });
  useEffect(() => schemaStore.getState().watch(PAGE_PATHS.params), []);
  useEffect(() => {
    if (files === undefined || params === undefined) return;
    // the links are those of this revision
    if (params.status !== "failed" && params.revision !== revision) return;
    let live = true;
    const has = (path: string) => files.some((f) => f.path === path);
    const resolve = async (): Promise<SamplesheetTarget> => {
      if (chosen !== null && has(chosen) && (await isSheet(chosen)))
        return { status: "ready", path: chosen };
      const view = params.status === "failed" ? null : params.view;
      const linked =
        view == null ? null : schemaSwitch(view, PAGE_PATHS.params).rows;
      if (view != null && linked !== null)
        return has(linked)
          ? { status: "ready", path: linked }
          : {
              status: "missing",
              path: linked,
              param:
                Object.entries(view.samplesheets).find(
                  ([, path]) => path === linked,
                )?.[0] ?? null,
            };
      if (
        has(PAGE_PATHS.samplesheets) &&
        (await isSheet(PAGE_PATHS.samplesheets))
      )
        return { status: "ready", path: PAGE_PATHS.samplesheets };
      // a schema that can't be read hides its links, so there may be samplesheets
      return view != null && view.status !== "ok" && view.status !== "missing"
        ? { status: "unreadable" }
        : { status: "none" };
    };
    void resolve().then((next) => {
      if (!live) return;
      setTarget(next);
      if (next.status === "ready")
        pageStore.getState().chooseFile("samplesheets", next.path);
    });
    return () => {
      live = false;
    };
  }, [revision, files, chosen, params]);
  return target;
}
