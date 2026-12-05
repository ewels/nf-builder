import type {
  PaletteViewCategory,
  PaletteViewItem,
  Point,
} from "@nf-builder/engine";
import type { JSX, ReactNode } from "react";
import { ChevronIcon } from "../shell/icons";
import { PaletteItemRow } from "./palette-item-row";

export function PaletteCategorySection({
  category,
  expanded,
  searching,
  onToggle,
  onAdd,
  extra,
}: {
  readonly category: PaletteViewCategory;
  readonly expanded: boolean;
  readonly searching: boolean;
  readonly onToggle: () => void;
  readonly onAdd: (item: PaletteViewItem, at: Point | null) => void;
  /** Rendered after the category's own items (the "From plugins" list, F-505). */
  readonly extra?: ReactNode;
}): JSX.Element {
  const id = `palette-category-${category.id}`;
  const open = searching || expanded;
  const count =
    category.items.length +
    category.groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <div className="palette-category">
      <h3 className="palette-category-heading">
        <button
          type="button"
          id={`${id}-button`}
          className="palette-category-button"
          aria-expanded={open}
          aria-controls={id}
          aria-disabled={searching ? "true" : undefined}
          onClick={() => {
            if (!searching) onToggle();
          }}
        >
          <ChevronIcon direction={open ? "down" : "right"} />
          {category.label}
          <span className="palette-count" aria-hidden="true">
            {count}
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {category.groups.length === 0 &&
        (category.items.length > 0 || extra === undefined) ? (
          <ul className="palette-list" aria-label={category.label}>
            {category.items.map((item) => (
              <PaletteItemRow key={item.key} item={item} onAdd={onAdd} />
            ))}
          </ul>
        ) : (
          category.groups.map((group) => {
            const headingId = `${id}-group-${group.id}`;
            return (
              <div key={group.id} className="palette-group">
                <h4 id={headingId} className="palette-group-heading">
                  {group.label}
                </h4>
                <ul
                  className="palette-list is-grid"
                  aria-labelledby={headingId}
                >
                  {group.items.map((item) => (
                    <PaletteItemRow key={item.key} item={item} onAdd={onAdd} />
                  ))}
                </ul>
              </div>
            );
          })
        )}
        {extra}
      </div>
    </div>
  );
}
