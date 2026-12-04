import {
  type ModuleGroup,
  moduleMarks,
  portsSummary,
  type RegistryModule,
  shortName,
} from "@nf-builder/sources";
import { type JSX, useId, useState } from "react";
import { GlyphIcon, PALETTE_GLYPHS } from "../glyphs";
import { writePaletteDrag } from "../palette/palette-drag";
import { REGISTRY_PAGE, useLazyWindow, windowOf } from "./lazy-window";
import {
  liveOnlyReason,
  noComponentReason,
  registryItemKey,
} from "./registry-insert";

const count = (n: number) => n.toLocaleString("en-GB");

type Plugin = { readonly id: string; readonly summary: string };

/** What `ports.json` holds for a module, read when its row is first focused or pointed at (LA-23, ADR 0058). */
export type PortsLoader = (
  name: string,
) => Promise<Parameters<typeof portsSummary>[0]>;

const NO_PORTS: PortsLoader = async () => null;

/**
 * A registry module row (F-504, IO-32, UX-15, QA-11): a button, so Enter, Space and a click insert the module at the
 * viewport centre and a drag onto the canvas does so at the pointer. Its description, then the ports meta.yml lists
 * (read on first focus or pointer enter), is its accessible description (LA-23). A module with no snapshot release or no
 * component name is `aria-disabled` and says why; in read-only a press or drop is refused by the store with its message.
 */
export function RegistryModuleRow({
  module,
  onInsert,
  loadPorts,
}: {
  readonly module: RegistryModule;
  readonly onInsert: (name: string) => void;
  readonly loadPorts: PortsLoader;
}): JSX.Element {
  const id = useId();
  const [ports, setPorts] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const read = () => {
    if (asked) return;
    setAsked(true);
    loadPorts(module.name).then(
      (p) => setPorts(portsSummary(p)),
      () => setPorts(null),
    );
  };
  return (
    <RegistryModuleRowView
      module={module}
      descriptionId={id}
      ports={ports}
      onRead={read}
      onInsert={onInsert}
    />
  );
}

/** The presentational row: `ports` is the summary text once read, else null. */
export function RegistryModuleRowView({
  module,
  descriptionId,
  ports,
  onRead,
  onInsert,
}: {
  readonly module: RegistryModule;
  /** The id of the hidden description: from `useId`, so rows can't collide. */
  readonly descriptionId: string;
  readonly ports: string | null;
  readonly onRead: () => void;
  readonly onInsert: (name: string) => void;
}): JSX.Element {
  const { name } = module;
  const marks = moduleMarks(module);
  const blocked =
    module.version === null
      ? liveOnlyReason(name)
      : module.component === null
        ? noComponentReason(name)
        : null;
  return (
    <li
      className="registry-item"
      data-name={name}
      title={`${name} · ${module.description}`}
    >
      <button
        type="button"
        className="registry-item-button"
        draggable={blocked === null}
        aria-disabled={blocked === null ? undefined : "true"}
        aria-describedby={descriptionId}
        onFocus={onRead}
        onPointerEnter={onRead}
        onClick={() => {
          if (blocked === null) onInsert(name);
        }}
        onDragStart={(event) => {
          if (blocked === null)
            writePaletteDrag(event.dataTransfer, registryItemKey(name));
          else event.preventDefault();
        }}
      >
        <GlyphIcon
          glyph={PALETTE_GLYPHS[marks.kind]}
          className="palette-glyph"
        />
        <span className="visually-hidden">{marks.kind}</span>
        <span className="registry-item-label">{shortName(name)}</span>
        {marks.typed ? (
          <span className="registry-badge-typed">typed</span>
        ) : null}
      </button>
      <span id={descriptionId} className="visually-hidden">
        {[module.description, blocked, ports].filter(Boolean).join(" ")}
      </span>
    </li>
  );
}

/** The drag key of a registry plugin row: the drop handler resolves the version itself (F-505, UX-15). */
export const REGISTRY_PLUGIN_KEY = "registry-plugin:";

/**
 * A registry plugin row (F-505, IO-33, UX-15): a button, so Enter, Space and a click add the plugin to `nextflow.config`
 * and a drag onto the canvas does the same. Its summary is its accessible description (QA-11). The text "added" marks a
 * declared plugin (QA-12). Read-only (F-703): `aria-disabled`, not draggable, and a press adds nothing.
 */
export function RegistryPluginRow({
  id,
  summary,
  added,
  readOnly,
  onAdd,
}: {
  readonly id: string;
  readonly summary: string;
  readonly added: boolean;
  readonly readOnly: boolean;
  readonly onAdd: (id: string) => void;
}): JSX.Element {
  const describedBy = `registry-plugin-${id.replace(/[^A-Za-z0-9_-]/g, "-")}-summary`;
  return (
    <li className="registry-item" data-name={id} title={summary}>
      <button
        type="button"
        className="registry-item-button"
        draggable={!readOnly}
        aria-disabled={readOnly ? "true" : undefined}
        aria-describedby={describedBy}
        onClick={() => {
          if (!readOnly) onAdd(id);
        }}
        onDragStart={(event) => {
          if (readOnly) event.preventDefault();
          else
            writePaletteDrag(event.dataTransfer, `${REGISTRY_PLUGIN_KEY}${id}`);
        }}
      >
        <GlyphIcon glyph={PALETTE_GLYPHS.plugin} className="palette-glyph" />
        <span className="registry-item-label">{id}</span>
        {added ? <span className="registry-badge-added">added</span> : null}
      </button>
      <span id={describedBy} className="visually-hidden">
        {summary}
      </span>
    </li>
  );
}

function ShowMore({
  next,
  total,
  more,
  sentinelRef,
}: {
  readonly next: number;
  readonly total: number;
  readonly more: () => void;
  readonly sentinelRef: (el: HTMLElement | null) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="registry-more"
      ref={sentinelRef}
      onClick={more}
    >
      Show {count(next)} more (of {count(total)})
    </button>
  );
}

function LazyRows<T>({
  items,
  label,
  row,
}: {
  readonly items: readonly T[];
  readonly label: string;
  readonly row: (item: T) => JSX.Element;
}): JSX.Element {
  const total = items.length;
  const { limit, more, sentinelRef } = useLazyWindow(total, items);
  const { shown, remaining } = windowOf(items, limit);
  return (
    <>
      <ul className="registry-items" aria-label={label}>
        {shown.map(row)}
      </ul>
      {remaining > 0 ? (
        <ShowMore
          next={Math.min(REGISTRY_PAGE, remaining)}
          total={total}
          more={more}
          sentinelRef={sentinelRef}
        />
      ) : null}
    </>
  );
}

function ListHeading({
  title,
  total,
}: {
  readonly title: string;
  readonly total: number;
}): JSX.Element {
  return (
    <h3 className="palette-category-heading">
      <span className="registry-heading-label">
        {title}
        <span className="registry-count">{count(total)}</span>
      </span>
    </h3>
  );
}

/** Search results only (UX-14): modules grouped by namespace, each group in 100-row windows. */
export function RegistryModules({
  groups,
  total,
  onInsert = () => undefined,
  loadPorts = NO_PORTS,
}: {
  readonly groups: readonly ModuleGroup[];
  readonly total: number;
  readonly onInsert?: (name: string) => void;
  readonly loadPorts?: PortsLoader;
}): JSX.Element {
  return (
    <div className="registry-list">
      <ListHeading title="Modules" total={total} />
      <div id="registry-modules">
        {groups.map((group) => (
          <div key={group.namespace} className="registry-group">
            <h4 className="registry-group-heading">
              <span className="registry-heading-label registry-group-label">
                <span>{group.namespace}</span>
                <span className="registry-count">
                  {count(group.modules.length)}
                </span>
              </span>
            </h4>
            <div id={`registry-ns-${group.namespace}`}>
              <LazyRows
                items={group.modules}
                label={group.namespace}
                row={(m) => (
                  <RegistryModuleRow
                    key={m.name}
                    module={m}
                    onInsert={onInsert}
                    loadPorts={loadPorts}
                  />
                )}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RegistryPlugins({
  plugins,
  declared,
  readOnly,
  onAdd,
}: {
  readonly plugins: readonly Plugin[];
  /** Ids of the plugins `nextflow.config` declares. */
  readonly declared: ReadonlySet<string>;
  readonly readOnly: boolean;
  readonly onAdd: (id: string) => void;
}): JSX.Element {
  return (
    <div className="registry-list">
      <ListHeading title="Plugins" total={plugins.length} />
      <div id="registry-plugins">
        <LazyRows
          items={plugins}
          label="Plugins"
          row={(p) => (
            <RegistryPluginRow
              key={p.id}
              id={p.id}
              summary={p.summary}
              added={declared.has(p.id)}
              readOnly={readOnly}
              onAdd={onAdd}
            />
          )}
        />
      </div>
    </div>
  );
}
