// The Configuration page (F-720, ADR 0132): the project's config files, the form of the one shown and the details of what
// is selected in it, or how to create nextflow.config.
import { languageOf, registryFolderOf } from "@nf-builder/engine";
import { type JSX, useEffect, useState } from "react";
import { useStore } from "zustand";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { ConfigDetails } from "../config/config-details";
import { ConfigPane } from "../config/config-pane";
import { configStore } from "../config/config-store";
import { COLLAPSED_WIDTH, useLayout } from "../layout/layout-store";
import { useProblems } from "../problems/problems-store";
import { PageModes, PagePanel } from "../views/page-panel";
import { CONFIG_MODES } from "../views/view-mode";
import { ColumnSeparator } from "./column-separator";
import { PAGE_PATHS } from "./page-files";
import { PageFrame, useKeepPageFocus } from "./page-frame";
import { pageStore } from "./page-store";
import { SideColumn } from "./side-column";

const ROOT = PAGE_PATHS.config;

export function ConfigPage(): JSX.Element {
  const files = useWorkspace((s) => s.summary?.files);
  const registry = useProblems((s) => s.registry);
  const chosen = useStore(pageStore, (s) => s.files.config);
  const configs = (files ?? [])
    .map((f) => f.path)
    .filter((path) => languageOf(path) === "config");
  const path = chosen !== null && configs.includes(chosen) ? chosen : ROOT;
  const present = configs.includes(path);
  // root first, even while it is missing; a registry module's config only while it is shown (FI-22)
  const listed = [
    ROOT,
    ...configs
      .filter(
        (p) =>
          p !== ROOT && (p === path || registryFolderOf(p, registry) === null),
      )
      .sort(),
  ];
  useKeepPageFocus(present ? "file" : "missing");
  return (
    <PageFrame
      title="Configuration"
      path={path}
      badge={present ? undefined : { tone: "neutral", text: "Not created yet" }}
      actions={
        present ? <PageModes path={path} modes={CONFIG_MODES} /> : undefined
      }
      layout="fill"
    >
      {listed.length < 2 ? null : (
        <nav className="config-files" aria-label="Config files">
          <ul>
            {listed.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  className="config-file mono"
                  data-path={p}
                  aria-current={p === path ? "true" : undefined}
                  title={p}
                  onClick={() => pageStore.getState().chooseFile("config", p)}
                >
                  {p}
                  {configs.includes(p) ? null : (
                    <span className="config-file-state">not created yet</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {present ? <ConfigBody path={path} /> : <ConfigMissing />}
    </PageFrame>
  );
}

/** The form and code of a config file, with the details column of the Workflow page. */
function ConfigBody({ path }: { readonly path: string }): JSX.Element {
  useEffect(() => configStore.getState().watch(path), [path]);
  const right = useLayout((s) => s.right);
  return (
    <>
      <PagePanel
        path={path}
        modes={CONFIG_MODES}
        visual={<ConfigPane path={path} />}
      />
      {right.collapsed ? null : (
        <ColumnSeparator side="right" label="Resize details" />
      )}
      <div
        className="config-side"
        style={{ width: right.collapsed ? COLLAPSED_WIDTH : right.width }}
      >
        <SideColumn
          side="right"
          label="Details"
          header={<h2 className="column-title">Details</h2>}
        >
          <ConfigDetails path={path} />
        </SideColumn>
      </div>
    </>
  );
}

/** A project without its root config: one empty file, as one undo step. */
function ConfigMissing(): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    pageStore.getState().setMode(ROOT, "graph");
    const { apply, session } = canvasStore.getState();
    const outcome = await apply({ kind: "createFile", path: ROOT }, session);
    setBusy(false);
    if (!outcome.ok) setError(outcome.message);
  };
  return (
    <div className="config-missing">
      <div className="page-missing">
        <h3>Set how this pipeline runs</h3>
        <p>
          <code>{ROOT}</code> sets resources, containers, profiles and the
          pipeline's name and version.
        </p>
        <div className="page-missing-action">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={busy}
            onClick={() => void create()}
          >
            Create {ROOT}
          </button>
          <span className="page-hint">
            Adds an empty <code>{ROOT}</code>. You can undo this.
          </span>
        </div>
        {error === null ? null : (
          <p className="page-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
