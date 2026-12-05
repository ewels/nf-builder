import type { JSX, ReactNode } from "react";
import { type Side, useLayout } from "../layout/layout-store";
import { IconButton } from "../ui/icon-button";
import { ChevronIcon } from "./icons";

interface SideColumnProps {
  readonly side: Side;
  readonly label: string;
  /** The column heading or tab control; hidden while collapsed. */
  readonly header: ReactNode;
  readonly children?: ReactNode;
  /** False in read-only mode (F-703): no toggle, and the body shows whatever the stored layout says. Default true. */
  readonly collapsible?: boolean;
}

export function SideColumn({
  side,
  label,
  header,
  children,
  collapsible = true,
}: SideColumnProps): JSX.Element {
  const id = `column-${side}`;
  const stored = useLayout((s) => s[side].collapsed);
  const collapsed = collapsible && stored;
  const toggle = useLayout((s) => s.toggleCollapsed);
  const name = `${collapsed ? "Expand" : "Collapse"} ${label.toLowerCase()}`;
  // The chevron points where the column will move: collapsing the left column points left.
  const direction = collapsed ? (side === "left" ? "right" : "left") : side;
  return (
    <aside
      id={id}
      aria-label={label}
      className={`column column-${side}${collapsed ? " is-collapsed" : ""}`}
    >
      <div className="column-header">
        {collapsed ? null : header}
        {collapsible ? (
          <IconButton
            id={`${id}-toggle`}
            size="sm"
            tooltipSide="bottom"
            aria-expanded={!collapsed}
            aria-controls={`${id}-body`}
            label={name}
            icon={<ChevronIcon direction={direction} />}
            onClick={() => toggle(side)}
          />
        ) : null}
      </div>
      <div id={`${id}-body`} className="column-body" hidden={collapsed}>
        {children}
      </div>
    </aside>
  );
}
