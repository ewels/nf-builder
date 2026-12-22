// The Workflow page (F-719, ADR 0131): the palette and files, the canvas and editor, and the details, as three columns.
import { type JSX, useEffect, useRef } from "react";
import { DetailsHeader } from "../details/details-header";
import { DetailsPane } from "../details/details-pane";
import { COLLAPSED_WIDTH, useLayout } from "../layout/layout-store";
import { ProblemsPanel } from "../problems/problems-panel";
import { useReadOnly } from "../read-only/read-only-store";
import { TabPanel } from "../views/tab-panel";
import { ColumnSeparator } from "./column-separator";
import { LeftColumn } from "./left-column";
import { pageStore } from "./page-store";
import { SideColumn } from "./side-column";
import { TabStrip } from "./tab-strip";

export function WorkflowPage({
  languageVersion,
}: {
  readonly languageVersion: string | undefined;
}): JSX.Element {
  const readOnly = useReadOnly();
  const left = useLayout((s) => s.left);
  const right = useLayout((s) => s.right);
  const leftWidth = left.collapsed ? COLLAPSED_WIDTH : left.width;
  const rightWidth = right.collapsed ? COLLAPSED_WIDTH : right.width;
  const main = useRef<HTMLElement>(null);
  // coming from another page, the centre takes the focus, unless something in it already has
  useEffect(() => {
    if (!pageStore.getState().focusPending) return;
    if (main.current?.contains(document.activeElement) !== true)
      main.current?.focus();
    pageStore.getState().clearFocus();
  }, []);
  return (
    <div
      className={readOnly ? "app-columns is-read-only" : "app-columns"}
      style={
        readOnly
          ? undefined
          : {
              gridTemplateColumns: `${leftWidth}px minmax(0, 1fr) ${rightWidth}px`,
            }
      }
    >
      {readOnly ? null : <LeftColumn languageVersion={languageVersion} />}
      {readOnly || left.collapsed ? null : (
        <ColumnSeparator side="left" label="Resize components and files" />
      )}
      <main
        ref={main}
        className="column column-centre"
        aria-label="Canvas and editor"
        tabIndex={-1}
      >
        <TabStrip />
        <TabPanel />
        <ProblemsPanel />
      </main>
      {readOnly || right.collapsed ? null : (
        <ColumnSeparator side="right" label="Resize details" />
      )}
      <SideColumn
        side="right"
        label="Details"
        header={<DetailsHeader />}
        collapsible={!readOnly}
      >
        <DetailsPane />
      </SideColumn>
    </div>
  );
}
