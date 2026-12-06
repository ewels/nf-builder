import {
  groupModules,
  type RegistryErrorCode,
  type RegistryIndex,
  type RegistryMatches,
} from "@nf-builder/sources";
import { type JSX, useEffect, useMemo, useState } from "react";
import {
  addRegistryPlugin,
  insertRegistryModule,
} from "../palette/use-palette-add";
import { useReadOnly } from "../read-only/read-only-store";
import { RefreshIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { EmptyState } from "../ui/state";
import { formatAge, formatBuildTime, formatDay } from "./age";
import { usePlugins } from "./plugin-store";
import {
  type PortsLoader,
  RegistryModules,
  RegistryPlugins,
} from "./registry-lists";
import {
  type RegistryState,
  registryStore,
  useRegistry,
} from "./registry-store";

const SOURCE_ID = "registry-source";

const FAILURE_MESSAGES: Record<RegistryErrorCode, string> = {
  unavailable: "No registry snapshot is available on this site.",
  network:
    "Couldn't load registry modules. Check your connection, then refresh.",
  timeout:
    "Couldn't load registry modules. Check your connection, then refresh.",
  invalid: "The registry snapshot couldn't be read.",
  http: "The registry snapshot couldn't be read.",
};

interface RegistrySectionViewProps {
  readonly state: RegistryState;
  readonly now: Date;
  readonly query: string;
  /** Null until the registry is ready; ignored while the query is empty (search only, UX-14). */
  readonly matches: RegistryMatches | null;
  readonly onRefresh: () => void;
  /** Ids of the plugins `nextflow.config` declares (F-505). */
  readonly declared?: ReadonlySet<string>;
  readonly readOnly?: boolean;
  readonly onAddPlugin?: (id: string) => void;
  /** Inserts a module (F-504); its ports come from `loadPorts` (LA-23). */
  readonly onInsertModule?: (name: string) => void;
  readonly loadPorts?: PortsLoader;
}

const NO_PLUGINS: ReadonlySet<string> = new Set();

const count = (n: number, singular: string, plural: string): string =>
  `${n.toLocaleString("en-GB")} ${n === 1 ? singular : plural}`;

/** "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026." or "... Live from registry.nextflow.io." (F-714, UX-14). */
export function registryPrompt(index: RegistryIndex): string {
  return `Type to search ${count(index.modules.length, "module", "modules")} and ${count(index.plugins.length, "plugin", "plugins")}. ${
    index.source === "live"
      ? "Live from registry.nextflow.io."
      : `Snapshot from ${formatDay(index.asOf)}.`
  }`;
}

/** Presentational: the registry.nextflow.io section of the palette (UX-14). */
export function RegistrySectionView({
  state,
  now,
  query,
  matches,
  onRefresh,
  declared = NO_PLUGINS,
  readOnly = false,
  onAddPlugin = () => undefined,
  onInsertModule,
  loadPorts,
}: RegistrySectionViewProps): JSX.Element {
  const searching = query.trim() !== "";
  const groups = useMemo(
    () => (searching && matches ? groupModules(matches.modules) : []),
    [searching, matches],
  );
  const index = state.status === "ready" ? state.index : null;
  const canRefresh = state.status === "ready" || state.status === "failed";
  const refreshing = canRefresh && state.refreshing;
  // The live region holds only what changes on a state change; the age is in the refresh button's tooltip.
  let status: string;
  if (refreshing) status = "Refreshing…";
  else if (index) status = registryPrompt(index);
  else if (state.status === "failed")
    status = FAILURE_MESSAGES[state.failure.code];
  else status = "Loading registry modules…";
  const title = !index
    ? "Refresh registry data"
    : index.source === "live"
      ? `Live · updated ${formatAge(index.asOf, now)}; read ${formatBuildTime(index.asOf)}; snapshot built ${formatBuildTime(index.snapshotAt)}`
      : `Snapshot · updated ${formatAge(index.asOf, now)}; built ${formatBuildTime(index.asOf)}`;

  return (
    <section aria-labelledby="registry-heading" className="palette-registry">
      <div className="registry-heading-row">
        <h2 id="registry-heading" className="palette-heading">
          Registry
        </h2>
        <IconButton
          size="sm"
          tooltipSide="bottom"
          label="Refresh registry data"
          tooltip={title}
          icon={<RefreshIcon />}
          aria-describedby={SOURCE_ID}
          aria-busy={refreshing}
          disabled={!canRefresh || refreshing}
          onClick={onRefresh}
        />
      </div>
      <p id={SOURCE_ID} className="registry-source">
        <span aria-live="polite">{status}</span>
      </p>
      {index?.liveFailure ? (
        <p className="registry-note">The live registry couldn't be reached.</p>
      ) : null}
      {state.status === "ready" && state.refreshFailure ? (
        <p className="registry-note">Couldn't refresh the registry data.</p>
      ) : null}
      {index && matches ? (
        searching ? (
          matches.modules.length + matches.plugins.length === 0 ? (
            <div role="status">
              <EmptyState
                icon="search"
                title={`No modules or plugins match “${query.trim()}”`}
              >
                Check the spelling, or search by tool name.
              </EmptyState>
            </div>
          ) : (
            <>
              {matches.modules.length > 0 ? (
                <RegistryModules
                  groups={groups}
                  total={matches.modules.length}
                  onInsert={onInsertModule}
                  loadPorts={loadPorts}
                />
              ) : null}
              {matches.plugins.length > 0 ? (
                <RegistryPlugins
                  plugins={matches.plugins}
                  declared={declared}
                  readOnly={readOnly}
                  onAdd={onAddPlugin}
                />
              ) : null}
            </>
          )
        ) : null
      ) : null}
      <p className="registry-note">
        <a
          href="https://registry.nextflow.io"
          target="_blank"
          rel="noopener noreferrer"
        >
          Browse registry.nextflow.io
        </a>
      </p>
    </section>
  );
}

/** Wires the store and a 60 s clock. */
export function RegistrySection({
  query,
  matches,
}: {
  readonly query: string;
  readonly matches: RegistryMatches | null;
}): JSX.Element {
  const state = useRegistry((s) => s.state);
  const load = useRegistry((s) => s.load);
  const refresh = useRegistry((s) => s.refresh);
  const readOnly = useReadOnly();
  const declaredPlugins = usePlugins((s) => s.declared);
  const declared = useMemo(
    () => new Set(declaredPlugins.map((p) => p.id)),
    [declaredPlugins],
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <RegistrySectionView
      state={state}
      now={now}
      query={query}
      matches={matches}
      onRefresh={refresh}
      declared={declared}
      readOnly={readOnly}
      onAddPlugin={(id) => void addRegistryPlugin(id)}
      onInsertModule={(name) => void insertRegistryModule(name)}
      loadPorts={(name) => registryStore.getState().client().ports(name)}
    />
  );
}
