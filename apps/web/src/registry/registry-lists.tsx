import { type ModuleGroup, moduleMarks, shortName } from "@nf-builder/sources";
import type { JSX } from "react";
import { GlyphIcon, PALETTE_GLYPHS } from "../glyphs";
import { writePaletteDrag } from "../palette/palette-drag";
import { REGISTRY_PAGE, useLazyWindow, windowOf } from "./lazy-window";

const count = (n: number) => n.toLocaleString("en-GB");

type Plugin = { readonly id: string; readonly summary: string };

function RegistryRow({
  name,
  label,
  title,
  icon,
  typed,
  announceKind,
}: {
  readonly name: string;
  readonly label: string;
  readonly title: string;
  readonly icon: "process" | "workflow" | "plugin";
  readonly typed?: boolean;
  readonly announceKind?: boolean;
}): JSX.Element {
  return (
    <li className="registry-item" data-name={name} title={title}>
      <GlyphIcon glyph={PALETTE_GLYPHS[icon]} className="palette-glyph" />
      {announceKind ? <span className="visually-hidden">{icon}</span> : null}
      <span className="registry-item-label">{label}</span>
      {typed ? <span className="registry-badge-typed">typed</span> : null}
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
      <span className="palette-category-button">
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
}: {
  readonly groups: readonly ModuleGroup[];
  readonly total: number;
}): JSX.Element {
  return (
    <div className="registry-list">
      <ListHeading title="Modules" total={total} />
      <div id="registry-modules">
        {groups.map((group) => (
          <div key={group.namespace} className="registry-group">
            <h4 className="registry-group-heading">
              <span className="palette-category-button registry-group-button">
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
                row={(m) => {
                  const marks = moduleMarks(m);
                  return (
                    <RegistryRow
                      key={m.name}
                      name={m.name}
                      label={shortName(m.name)}
                      title={`${m.name} · ${m.description}`}
                      icon={marks.kind}
                      typed={marks.typed}
                      announceKind
                    />
                  );
                }}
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
