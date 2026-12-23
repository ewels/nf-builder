// The diff of one changed path on the GitHub page (F-411, UX-63): the baseline text on the left, the current text on the right. An
// added file has an empty left side, a deleted file an empty right side, a binary file a note. Monaco loads lazily (QA-01).
import { type JSX, lazy, Suspense, useEffect, useState } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { LoadBoundary } from "../code/load-boundary";
import { editorLanguageOf } from "../files/file-kinds";
import type { ChangeKind } from "./change-entries";

const TextDiff = lazy(() => import("../code/text-diff"));

/** `null` for a side means "binary". */
export function PushDiff(props: {
  readonly path: string;
  readonly original: string | null;
  readonly modified: string | null;
}): JSX.Element {
  const { path, original, modified } = props;
  if (original === null || modified === null)
    return (
      <p className="muted" role="status">
        Binary file: no text diff.
      </p>
    );
  return (
    <div className="push-diff">
      <LoadBoundary message="The code diff couldn't load.">
        <Suspense fallback={<p className="muted">Loading the diff…</p>}>
          <TextDiff
            name={path}
            language={editorLanguageOf(path)}
            original={original}
            modified={modified}
            label={`Changes to ${path}`}
            sideBySide
          />
        </Suspense>
      </LoadBoundary>
    </div>
  );
}

export interface DiffSources {
  /** Baseline text of the path, `{binary: true}`, or null when the baseline has no such file. */
  baseline(
    path: string,
    signal: AbortSignal,
  ): Promise<string | null | "binary">;
  /** Current text, `"binary"`, or null when the file is gone. */
  current(path: string): Promise<string | null | "binary">;
}

type Loaded =
  | { readonly kind: "loading" }
  | {
      readonly kind: "failed";
      readonly of: string;
      readonly message: string;
    }
  | {
      readonly kind: "ready";
      /** The path and kind these sides belong to. */
      readonly of: string;
      readonly original: string | null;
      readonly modified: string | null;
    };

/** Loads both sides of the selected path, then renders `PushDiff`. */
export function PushDiffLoader(props: {
  readonly path: string;
  readonly change: ChangeKind;
  readonly sources: DiffSources;
}): JSX.Element {
  const { path, change, sources } = props;
  const [loaded, setState] = useState<Loaded>({ kind: "loading" });
  // new sources for the same path (a refresh after a save) keep the sides on screen; a new path or kind starts from Loading
  const of = `${change}:${path}`;
  const state: Loaded =
    loaded.kind !== "loading" && loaded.of !== of
      ? { kind: "loading" }
      : loaded;
  const [attempt, setAttempt] = useState(0);
  // an edit, undo or redo of the file behind the diff: the path, its kind and the sources all stay the same
  const lastChange = useWorkspace((s) => s.lastChange);
  const revision = lastChange?.paths.includes(path) ? lastChange.revision : 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger, `revision` re-reads after an edit
  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      const left =
        change === "added" ? "" : await sources.baseline(path, abort.signal);
      const right = change === "deleted" ? "" : await sources.current(path);
      const side = (v: string | null | "binary") =>
        v === "binary" ? null : (v ?? "");
      if (!abort.signal.aborted)
        setState({
          kind: "ready",
          of,
          original: side(left),
          modified: side(right),
        });
    })().catch((error: unknown) => {
      if (!abort.signal.aborted)
        setState({
          kind: "failed",
          of,
          message:
            `The diff couldn't load. ${error instanceof Error ? error.message : ""}`.trim(),
        });
    });
    return () => abort.abort();
  }, [path, change, of, sources, attempt, revision]);

  if (state.kind === "loading")
    return (
      <p className="muted" role="status">
        Loading the diff…
      </p>
    );
  if (state.kind === "failed")
    return (
      <p className="muted" role="status">
        {state.message}{" "}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  return (
    <PushDiff path={path} original={state.original} modified={state.modified} />
  );
}
