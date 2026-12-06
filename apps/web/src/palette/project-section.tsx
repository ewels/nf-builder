// The palette's "This project" section: the processes, workflows and agents the project's other scripts declare, so a
// local module such as FASTQC can be found by search and added like any other item. Adding one includes it (or calls
// it, or includes it again under an alias when this workflow calls it already) and adds a call (F-314, UX-15).
import type { IncludeCandidate } from "@nf-builder/engine";
import { type JSX, useEffect, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { KindBadge, PALETTE_GLYPHS } from "../glyphs";
import { writePaletteDrag } from "./palette-drag";

/** The palette key of a project declaration: `project:<path>#<name>`. */
export const projectKey = (c: { path: string; name: string }): string =>
  `project:${c.path}#${c.name}`;

/** The path and name in a `project:` key, or null for any other key. */
export function parseProjectKey(
  key: string,
): { path: string; name: string } | null {
  if (!key.startsWith("project:")) return null;
  const rest = key.slice("project:".length);
  const hash = rest.lastIndexOf("#");
  return hash < 1
    ? null
    : { path: rest.slice(0, hash), name: rest.slice(hash + 1) };
}

/** `modules/local/fastqc` for `modules/local/fastqc/main.nf`: the file name says little when it is main.nf. */
const folderOf = (path: string): string =>
  path.endsWith("/main.nf") ? path.slice(0, -"/main.nf".length) : path;

/** The project's callable declarations for the active workflow tab; refreshed after every change to the project. */
export function useProjectCallables(): readonly IncludeCandidate[] {
  const tab = useWorkspace((s) => s.activeTab);
  const session = useWorkspace((s) => s.session);
  const revision = useWorkspace((s) => s.lastChange?.revision ?? 0);
  const workflowTab = useWorkspace(
    (s) => s.tabs.find((t) => t.id === s.activeTab)?.kind === "workflow",
  );
  const [found, setFound] = useState<readonly IncludeCandidate[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: session and revision are the refresh signals
  useEffect(() => {
    if (tab === null || !workflowTab) {
      setFound([]);
      return;
    }
    let current = true;
    void canvasStore
      .getState()
      .includeCandidates(tab, "project")
      .then((listed) => {
        if (current) setFound(listed.ok ? listed.candidates : []);
      });
    return () => {
      current = false;
    };
  }, [tab, workflowTab, session, revision]);
  return found;
}

/** The declarations whose name or path holds every word of the query. */
export function searchProject(
  all: readonly IncludeCandidate[],
  query: string,
): readonly IncludeCandidate[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((c) =>
    words.every((w) => `${c.name} ${c.path}`.toLowerCase().includes(w)),
  );
}

export function ProjectSection({
  shown,
  onAdd,
}: {
  readonly shown: readonly IncludeCandidate[];
  readonly onAdd: (key: string, label: string) => void;
}): JSX.Element | null {
  if (shown.length === 0) return null;
  return (
    <section
      aria-labelledby="palette-project-heading"
      className="palette-tree palette-project"
    >
      <h2 id="palette-project-heading" className="palette-heading">
        This project
      </h2>
      <ul className="palette-list" aria-label="This project">
        {shown.map((c) => {
          const glyph =
            PALETTE_GLYPHS[
              c.kind === "workflow"
                ? "workflow"
                : c.kind === "agent"
                  ? "agent"
                  : "process"
            ];
          const key = projectKey(c);
          return (
            <li key={key} className="palette-item" title={c.path}>
              <button
                type="button"
                className="palette-item-button"
                draggable
                onClick={() => onAdd(key, c.name)}
                onDragStart={(event) =>
                  writePaletteDrag(event.dataTransfer, key)
                }
              >
                <KindBadge letter={glyph.letter} kind={glyph.kind} />
                <span className="palette-item-label is-code">{c.name}</span>
                <span className="palette-item-path">{folderOf(c.path)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
