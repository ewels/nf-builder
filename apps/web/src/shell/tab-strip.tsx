import { type JSX, type KeyboardEvent, useEffect } from "react";
import {
  canvasStore,
  closesTab,
  useWorkspace,
  type WorkflowTab,
} from "../canvas/canvas-store";
import { useReadOnly } from "../read-only/read-only-store";
import { ActionIcon } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import { closeTabOrProject } from "./close-tab";
import { GlyphIcon } from "./icons";
import { openFilesView } from "./left-view";

export const workflowTabId = (id: string): string => `workflow-tab-${id}`;

/** The strip's layout: the tabs, then the Open file button (UX-20, ADR 0103); the view-mode toggle is in the panel bar. */
export function TabStripView({
  tabs,
  activeTab,
  onSelect,
  onClose,
  readOnly = false,
  closable = (t) => t.kind !== "workflow",
}: {
  readonly tabs: readonly WorkflowTab[];
  readonly activeTab: string | null;
  readonly onSelect: (id: string) => void;
  /** `byKeyboard`: closed with Delete, so focus should move to the tab that takes over. */
  readonly onClose: (id: string, byKeyboard?: boolean) => void;
  /** Below 1024 px (F-703, UX-04): the workflow tabs only, with no Open file button. */
  readonly readOnly?: boolean;
  /** Which tabs close: by default the file-like ones; the store adds every workflow tab but the default one (F-307, ADR 0055). */
  readonly closable?: (tab: WorkflowTab) => boolean;
}): JSX.Element {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Delete") {
      const id = (event.target as HTMLElement).id;
      const tab = tabs.find((t) => workflowTabId(t.id) === id);
      if (tab === undefined || !closable(tab)) return;
      event.preventDefault();
      onClose(tab.id, true);
      return;
    }
    const index = tabs.findIndex((t) => t.id === activeTab);
    const last = tabs.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const target = tabs[targets[event.key] ?? -1];
    if (!target) return;
    event.preventDefault();
    onSelect(target.id);
    document.getElementById(workflowTabId(target.id))?.focus();
  };
  return (
    <div className="tab-strip">
      {tabs.length === 0 ? (
        <span className="muted">No files open</span>
      ) : (
        <div className="workflow-tabs">
          <div
            role="tablist"
            aria-label="Open workflows and files"
            className="workflow-tablist"
            onKeyDown={move}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={workflowTabId(t.id)}
                className="workflow-tab"
                title={t.title}
                aria-selected={activeTab === t.id}
                aria-controls="canvas-panel"
                aria-keyshortcuts={closable(t) ? "Delete" : undefined}
                tabIndex={activeTab === t.id ? 0 : -1}
                onClick={() => onSelect(t.id)}
              >
                <GlyphIcon
                  name={
                    t.kind === "workflow"
                      ? "workflow"
                      : t.kind === "changes"
                        ? "sync"
                        : "file"
                  }
                />
                <span className="workflow-tab-label">{t.label}</span>
                {closable(t) ? (
                  // pointer-only: keyboard users close with Delete, so this stays out of the tab order and the a11y tree
                  <span
                    className="workflow-tab-close"
                    aria-hidden="true"
                    title={`Close ${t.label}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onClose(t.id);
                    }}
                  >
                    <GlyphIcon name="close" />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      )}
      {readOnly ? null : (
        <IconButton
          size="sm"
          label="Open file"
          tooltipSide="bottom"
          icon={<ActionIcon name="plus" />}
          onClick={openFilesView}
        />
      )}
    </div>
  );
}

export function TabStrip(): JSX.Element {
  const tabs = useWorkspace((s) => s.tabs);
  const activeTab = useWorkspace((s) => s.activeTab);
  const selectTab = useWorkspace((s) => s.selectTab);
  const summary = useWorkspace((s) => s.summary);
  const readOnly = useReadOnly();
  const workflows = summary?.workflows ?? [];
  // the active tab stays in view when the strip scrolls
  useEffect(() => {
    if (activeTab === null) return;
    document
      .getElementById(workflowTabId(activeTab))
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  return (
    <TabStripView
      tabs={tabs}
      closable={(t) =>
        closesTab(t, workflows, tabs.length) && !(readOnly && tabs.length === 1)
      }
      activeTab={activeTab}
      readOnly={readOnly}
      onSelect={(id) => void selectTab(id)}
      onClose={(id, byKeyboard) =>
        void closeTabOrProject(id).then(() => {
          const next = canvasStore.getState().activeTab;
          if (byKeyboard && next !== null)
            requestAnimationFrame(() =>
              document.getElementById(workflowTabId(next))?.focus(),
            );
        })
      }
    />
  );
}
