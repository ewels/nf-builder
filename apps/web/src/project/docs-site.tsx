// The body of the Docs site page (F-720, ADR 0132, FI-42, FI-43): what publishing would add, with Add, or the files and
// the one-time GitHub Pages step once nothing is missing.
import type { DocsPublishingPreview } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { CheckIcon, GlyphIcon } from "../shell/icons";
import { PAGE_PATHS } from "../shell/page-files";
import { LoadingState } from "../ui/state";
import { useProjects } from "./project-store";

const README = "README.md";
/** The files in the order they are listed: the two pages, the workflow, then the README. */
const ORDER = ["docs/usage.md", "docs/output.md", PAGE_PATHS.docs, README];
const rank = (path: string): number => ORDER.indexOf(path);

function PagesStep(): JSX.Element {
  return (
    <div className="card page-card">
      <h3 className="page-card-head">Turn on GitHub Pages once</h3>
      <p>In the repository's Settings → Pages, set Source to GitHub Actions.</p>
    </div>
  );
}

function DocsSetUpView({
  onOpen,
}: {
  readonly onOpen: (path: string) => void;
}): JSX.Element {
  return (
    <div className="page-missing">
      <div className="card page-card">
        <h3 className="page-card-head">Files</h3>
        <ul className="docs-files">
          {ORDER.map((path) => (
            <li key={path}>
              <CheckIcon />
              <button
                type="button"
                className="btn btn-link mono"
                onClick={() => onOpen(path)}
              >
                {path}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <PagesStep />
    </div>
  );
}

function DocsAddView({
  plan,
  busy,
  error,
  onAdd,
  pagesStep,
}: {
  readonly pagesStep: boolean;
  readonly plan: DocsPublishingPreview;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onAdd: () => void;
}): JSX.Element {
  const created = plan.creates
    .filter((path) => path !== README)
    .sort((a, b) => rank(a) - rank(b));
  const readmeCreated = plan.creates.includes(README);
  const added =
    plan.readme || readmeCreated
      ? [
          ...created.map((path) => [path, "New"] as const),
          [README, readmeCreated ? "New" : "Section added"] as const,
        ]
      : created.map((path) => [path, "New"] as const);
  return (
    <div className="page-missing">
      <h3>Publish a documentation site</h3>
      <p>
        Adds a GitHub Actions workflow that builds a documentation site from the
        pipeline with nf-docs and publishes it to GitHub Pages. Existing files
        are never overwritten.{" "}
        <a
          href="https://github.com/ewels/nf-docs"
          target="_blank"
          rel="noreferrer"
        >
          About nf-docs
        </a>
        .
      </p>
      <div className="card page-card">
        <h3 className="page-card-head">Files</h3>
        <ul className="docs-files">
          {added.map(([path, status]) => (
            <li key={path}>
              <span className="is-new">
                <GlyphIcon name="plus" />
              </span>
              <span className="mono">{path}</span>
              <span className="status is-new">{status}</span>
            </li>
          ))}
          {plan.kept.map((path) => (
            <li key={path}>
              <CheckIcon />
              <span className="mono">{path}</span>
              <span className="status">Kept as it is</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="page-missing-action">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={busy}
          onClick={onAdd}
        >
          {busy
            ? "Adding…"
            : plan.creates.length > 0
              ? `Add ${plan.creates.length} ${plan.creates.length === 1 ? "file" : "files"}`
              : "Add docs publishing"}
        </button>
        <p className="page-hint">
          After pushing, turn on GitHub Pages with the source set to GitHub
          Actions.
        </p>
      </div>
      {error === null ? null : (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
      {pagesStep ? <PagesStep /> : null}
    </div>
  );
}

export default function DocsSite({
  plan,
  setUp,
  error: previewError,
  pagesStep = false,
}: {
  /** Show the GitHub Pages step beside what is left to add (F-726). */
  readonly pagesStep?: boolean;
  readonly plan: DocsPublishingPreview | null;
  /** Nothing is left to add. */
  readonly setUp: boolean;
  readonly error: string | null;
}): JSX.Element {
  const add = useProjects((s) => s.addDocsPublishing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (plan === null)
    return previewError === null ? (
      <LoadingState>Loading…</LoadingState>
    ) : (
      <p className="page-error" role="alert">
        {previewError}
      </p>
    );
  if (setUp)
    return (
      <DocsSetUpView
        onOpen={(path) => void canvasStore.getState().openPath(path)}
      />
    );
  const run = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await add();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    setBusy(false);
  };
  return (
    <DocsAddView
      plan={plan}
      busy={busy}
      error={error}
      onAdd={() => void run()}
      pagesStep={pagesStep}
    />
  );
}
