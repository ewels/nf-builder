import type { JSX } from "react";
import { useEffect, useState } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { FilesPanel } from "../files/files-panel";
import { filesStore } from "../files/files-store";
import { useLayout } from "../layout/layout-store";
import { PalettePanel } from "../palette/palette-panel";
import { Segmented } from "../ui/segmented";
import { SideColumn } from "./side-column";

type LeftView = "components" | "files";
const VIEWS: readonly { readonly view: LeftView; readonly label: string }[] = [
  { view: "components", label: "Components" },
  { view: "files", label: "Files" },
];

function LeftColumnTabs({
  view,
  onChange,
}: {
  readonly view: LeftView;
  readonly onChange: (view: LeftView) => void;
}): JSX.Element {
  return (
    <Segmented
      semantics="tabs"
      aria-label="Left column view"
      className="left-tabs"
      options={VIEWS.map((v) => ({ value: v.view, label: v.label }))}
      value={view}
      onChange={onChange}
      idOf={(v) => `left-tab-${v}`}
      panelIdOf={(v) => `left-panel-${v}`}
    />
  );
}

/** Tells the Files store whether its panel can be seen; the returned cleanup says no, so an unmounted column (read-only, F-703) stops the pulls. */
export function syncFilesVisible(visible: boolean): () => void {
  filesStore.getState().setVisible(visible);
  return () => filesStore.getState().setVisible(false);
}

export function LeftColumn({
  languageVersion,
}: {
  readonly languageVersion: string | undefined;
}): JSX.Element {
  const [view, setView] = useState<LeftView>("components");
  const collapsed = useLayout((s) => s.left.collapsed);
  const noProject = useWorkspace((s) => s.summary === null);
  // the Files panel pulls its list only while it can be seen
  useEffect(
    () => syncFilesVisible(view === "files" && !collapsed),
    [view, collapsed],
  );
  return (
    <SideColumn
      side="left"
      label="Components and files"
      header={<LeftColumnTabs view={view} onChange={setView} />}
    >
      {/* Both panels stay mounted so the query and the loaded palette survive switching. */}
      <div
        role="tabpanel"
        id="left-panel-components"
        aria-labelledby="left-tab-components"
        hidden={view !== "components"}
      >
        <PalettePanel languageVersion={languageVersion} />
      </div>
      <div
        role="tabpanel"
        id="left-panel-files"
        // only the placeholder has nothing focusable inside, so only it is a tab stop (WAI-ARIA tabs pattern)
        tabIndex={noProject ? 0 : undefined}
        aria-labelledby="left-tab-files"
        hidden={view !== "files"}
      >
        <FilesPanel />
      </div>
    </SideColumn>
  );
}
