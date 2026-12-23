import type { JSX } from "react";
import { lazy, Suspense } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { useSchema } from "./schema-store";

// The form is in this chunk only, so nothing of it loads before the first schema page (AR-32, QA-01).
const SchemaEditor = lazy(() => import("./schema-editor"));

/** The form of a schema file on its page: `nextflow_schema.json` or a samplesheet schema (F-602, F-603, UX-27). */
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
