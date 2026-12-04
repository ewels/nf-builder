import type { JSX } from "react";
import { lazy, Suspense } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { useSchema } from "./schema-store";

// The form is in this chunk only, so nothing of it loads before the first schema tab (AR-32, QA-01).
const SchemaEditor = lazy(() => import("./schema-editor"));

/** The form of `nextflow_schema.json` in the canvas slot of a schema tab (F-602, UX-27). */
export function SchemaPane({ path }: { readonly path: string }): JSX.Element {
  const status = useSchema((s) => s.tabs[path]?.status ?? "loading");
  return (
    <section
      className="schema-pane"
      aria-label={`Schema form of ${path}`}
      data-schema-state={status}
    >
      <CanvasErrorBoundary message="The schema form couldn't load. Reload the page.">
        <Suspense fallback={<p className="muted">Loading the form…</p>}>
          <SchemaEditor path={path} />
        </Suspense>
      </CanvasErrorBoundary>
    </section>
  );
}
