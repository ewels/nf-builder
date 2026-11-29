import { type JSX, type KeyboardEvent, useRef } from "react";
import { COLUMN_LIMITS, type Side, useLayout } from "../layout/layout-store";
import { dragWidth, separatorKeyAction } from "../layout/separator";

interface ColumnSeparatorProps {
  readonly side: Side;
  readonly label: string;
}

const RESIZING_CLASS = "is-resizing";

/**
 * A native drag that starts while a separator is dragged (a palette item is draggable, F-308) would cancel the
 * pointer and stop the resize half way, so none starts until the pointer is released.
 */
const refuseNativeDrag = (event: Event) => event.preventDefault();

export function ColumnSeparator({
  side,
  label,
}: ColumnSeparatorProps): JSX.Element {
  const width = useLayout((s) => s[side].width);
  const setWidth = useLayout((s) => s.setWidth);
  const setCollapsed = useLayout((s) => s.setCollapsed);
  const drag = useRef<{ startX: number; startWidth: number } | undefined>(
    undefined,
  );
  const { min, max } = COLUMN_LIMITS[side];
  const controls = `column-${side}`;

  const end = () => {
    drag.current = undefined;
    document.documentElement.classList.remove(RESIZING_CLASS);
    document.removeEventListener("dragstart", refuseNativeDrag, true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const action = separatorKeyAction(side, event.key, width);
    if (!action) return;
    event.preventDefault();
    if (action.type === "resize") {
      setWidth(side, action.width);
      return;
    }
    setCollapsed(side, true);
    document.getElementById(`${controls}-toggle`)?.focus();
  };

  return (
    <hr
      className={`column-separator column-separator-${side}`}
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controls}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { startX: event.clientX, startWidth: width };
        document.documentElement.classList.add(RESIZING_CLASS);
        document.addEventListener("dragstart", refuseNativeDrag, true);
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        setWidth(
          side,
          dragWidth(
            side,
            drag.current.startWidth,
            drag.current.startX,
            event.clientX,
          ),
        );
      }}
      onLostPointerCapture={end}
      onKeyDown={onKeyDown}
    />
  );
}
