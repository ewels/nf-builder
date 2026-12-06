import type { Diagnostic, OutlineItem } from "@nf-builder/engine";
import {
  isModuleSpecPath,
  languageOf,
  METRO_MMD_PATH,
} from "@nf-builder/engine";
import type { JSX, ReactNode } from "react";
import { useEffect, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { editorLanguageOf, LANGUAGE_NAMES } from "../files/file-kinds";
import { MetroFileDetails } from "../metro/metro-details";
import { openPopup } from "../popup/popup-store";
import { useProblems } from "../problems/problems-store";
import { useReadOnly } from "../read-only/read-only-store";

type OutlineState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly items: readonly OutlineItem[] }
  | { readonly status: "unavailable"; readonly message: string };

/** The word for an outline item's kind (FI-31). */
const KIND_WORDS: Record<OutlineItem["kind"], string> = {
  featureFlag: "feature flag",
  include: "include",
  import: "import",
  params: "params",
  legacyParam: "param",
  record: "record",
  enum: "enum",
  process: "process",
  agent: "agent",
  workflow: "workflow",
  output: "output",
  function: "function",
  unparsed: "unparsed",
  statement: "statement",
};

const row = (item: OutlineItem): JSX.Element => (
  <>
    <span className="details-meta">{KIND_WORDS[item.kind]}</span>{" "}
    <span className="details-port-name">{item.name}</span>{" "}
    <span className="details-note">line {item.line}</span>
  </>
);

/** Whether a file is a Nextflow script, by the AR-01 rule (case-sensitive `.nf`). */
export const isScriptPath = (path: string): boolean =>
  languageOf(path) === "nextflow";

/**
 * The details of a file tab (FI-31, FI-32): its path and language, and for a script the declarations it holds, each a
 * button that shows the declaration in the code.
 */
export function FileDetailsView({
  path,
  language,
  kindLabel,
  extra,
  outline,
  onReveal,
  onEdit,
  readOnly = false,
}: {
  readonly path: string;
  readonly language: string;
  /** What the file is, shown in place of the language name (F-716). */
  readonly kindLabel?: string;
  /** Shown under the head, such as a problem note or a file's own actions. */
  readonly extra?: ReactNode;
  readonly outline: OutlineState | null;
  readonly onReveal?: (item: OutlineItem) => void;
  /** Opens the popup at the item's form address (F-323); rows with no address have no Edit button. */
  readonly onEdit?: (item: OutlineItem, opener: HTMLElement) => void;
  /** Nothing reveals code while read-only (ADR 0056), so the rows are plain text. */
  readonly readOnly?: boolean;
}): JSX.Element {
  return (
    <div
      className="details-pane details-file"
      data-details-state={outline?.status ?? "file"}
    >
      <div className="details-head-block">
        <h3 className="details-name">{path}</h3>
        <p className="details-kind hint">{kindLabel ?? language}</p>
      </div>
      {extra}
      {outline === null ? null : (
        <section className="details-section">
          <h3>Declarations</h3>
          {outline.status === "loading" ? (
            <p className="details-none">Loading…</p>
          ) : outline.status === "unavailable" ? (
            <p className="details-none">{outline.message}</p>
          ) : outline.items.length === 0 ? (
            <p className="details-none">None</p>
          ) : (
            <ul className="details-list">
              {outline.items.map((item) => (
                <li
                  key={`${item.range.start}:${item.kind}:${item.name}`}
                  className="details-outline-item"
                >
                  {readOnly ? (
                    <div className="details-outline-row">{row(item)}</div>
                  ) : (
                    <button
                      type="button"
                      className="details-outline-row"
                      onClick={() => onReveal?.(item)}
                    >
                      {row(item)}
                    </button>
                  )}
                  {readOnly || item.at === null ? null : (
                    <button
                      type="button"
                      className="details-outline-edit"
                      data-action="edit-declaration"
                      aria-label={`Edit ${KIND_WORDS[item.kind]} ${item.name}`}
                      onClick={(event) => onEdit?.(item, event.currentTarget)}
                    >
                      Edit
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** One array for "none", so the selector returns the same value each time (a new `[]` would re-render forever). */
const NO_DIAGNOSTICS: readonly Diagnostic[] = [];

/** The note under a meta.yml's head: the one problem, or how many there are; nothing when there are none (F-716). */
export function ProblemNote({
  messages,
}: {
  readonly messages: readonly string[];
}): JSX.Element | null {
  if (messages.length === 0) return null;
  return (
    <div className="details-problem-note">
      {messages.length === 1
        ? `1 problem: ${messages[0]}`
        : `${messages.length} problems`}
    </div>
  );
}

/** The active file tab's details: the outline of a `.nf` file is read from the worker at each change to it. */
export function FileDetails({ path }: { readonly path: string }): JSX.Element {
  const lastChange = useWorkspace((s) => s.lastChange);
  const session = useWorkspace((s) => s.session);
  const revision = lastChange?.paths.includes(path) ? lastChange.revision : 0;
  const isScript = isScriptPath(path);
  const readOnly = useReadOnly();
  const [outline, setOutline] = useState<OutlineState | null>(null);
  const isSpec = isModuleSpecPath(path);
  const problemMessages = useProblems((s) =>
    isSpec
      ? (s.sections.problems.find((g) => g.path === path)?.diagnostics ??
        NO_DIAGNOSTICS)
      : NO_DIAGNOSTICS,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `revision` and `session` read the outline again
  useEffect(() => {
    if (!isScript) {
      setOutline(null);
      return;
    }
    let current = true;
    setOutline((old) => old ?? { status: "loading" });
    void getEngine()
      .outline(path)
      .then(
        (result) => {
          if (!current) return;
          setOutline(
            "ok" in result
              ? { status: "unavailable", message: result.message }
              : { status: "ready", items: result.items },
          );
        },
        (error: unknown) => {
          if (current)
            setOutline({
              status: "unavailable",
              message: error instanceof Error ? error.message : String(error),
            });
        },
      );
    return () => {
      current = false;
    };
  }, [path, isScript, revision, session]);
  return (
    <FileDetailsView
      path={path}
      language={LANGUAGE_NAMES[editorLanguageOf(path)]}
      kindLabel={
        isSpec
          ? "Module spec (YAML)"
          : path === METRO_MMD_PATH
            ? "Metro map (nf-metro)"
            : undefined
      }
      extra={
        isSpec ? (
          <ProblemNote messages={problemMessages.map((d) => d.message)} />
        ) : path === METRO_MMD_PATH ? (
          <MetroFileDetails />
        ) : undefined
      }
      outline={outline}
      readOnly={readOnly}
      onReveal={(item) => canvasStore.getState().revealCode(path, item.range)}
      onEdit={(item, opener) => {
        if (item.at !== null) void openPopup({ at: item.at, opener });
      }}
    />
  );
}
