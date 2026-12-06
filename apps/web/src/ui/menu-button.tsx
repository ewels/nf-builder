// A More button that opens a menu under it (F-715, UX-70, QA-11): an icon button with `aria-haspopup="menu"` and
// `aria-expanded`, and the context menu at its bottom-left edge. Focus returns to the button on Escape or after an item.
import { type JSX, type ReactNode, useRef, useState } from "react";
import { ContextMenu, type MenuAction } from "./context-menu";
import { IconButton } from "./icon-button";

export function MenuButton({
  label,
  icon,
  items,
  menuLabel,
  size = "sm",
  fallbackFocus,
}: {
  /** The button's accessible name, such as "More for suffix". */
  readonly label: string;
  readonly icon: ReactNode;
  readonly items: readonly MenuAction[];
  /** The menu's accessible name. */
  readonly menuLabel?: string;
  readonly size?: "sm" | "md";
  /** Where focus goes when an item removes what the button belongs to. */
  readonly fallbackFocus?: () => HTMLElement | null;
}): JSX.Element {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  // a press on the button closes the open menu first (a click outside); the click that follows must not reopen it
  const wasOpen = useRef(false);
  return (
    <>
      <IconButton
        ref={ref}
        label={label}
        icon={icon}
        size={size}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        onPointerDown={() => {
          wasOpen.current = at !== null;
        }}
        onClick={() => {
          const reopen = !wasOpen.current;
          wasOpen.current = false;
          const box = ref.current?.getBoundingClientRect();
          if (reopen && box !== undefined)
            setAt({ x: box.left, y: box.bottom + 4 });
        }}
      />
      {at === null ? null : (
        <ContextMenu
          items={items}
          at={at}
          label={menuLabel ?? label}
          onClose={() => setAt(null)}
          fallbackFocus={fallbackFocus}
        />
      )}
    </>
  );
}
