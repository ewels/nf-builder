// A popup menu (F-319, UX-70, QA-11): role=menu, Arrow keys, Home and End, Enter or Space, Escape. Disabled items stay
// focusable and say why. Focus returns to whatever opened it, and a click outside closes it.
import { type JSX, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

export interface MenuAction {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  /** The reason the item can't run now; null or absent when it can. */
  readonly disabled?: string | null;
  run(): void;
}

interface ContextMenuProps {
  readonly items: readonly MenuAction[];
  /** Where to open it, in viewport pixels. */
  readonly at: { readonly x: number; readonly y: number };
  readonly onClose: () => void;
}

const itemsOf = (root: HTMLElement | null): HTMLElement[] => [
  ...(root?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
];

export function ContextMenu({
  items,
  at,
  onClose,
}: ContextMenuProps): JSX.Element {
  const base = useId();
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(
    document.activeElement as HTMLElement | null,
  );
  const close = useRef(onClose);
  close.current = onClose;
  const buttons = () => itemsOf(root.current);
  useEffect(() => {
    itemsOf(root.current)[0]?.focus();
    const away = (event: Event) => {
      if (!root.current?.contains(event.target as Node | null)) close.current();
    };
    document.addEventListener("pointerdown", away);
    const back = opener.current;
    return () => {
      document.removeEventListener("pointerdown", away);
      if (back?.isConnected) back.focus();
    };
  }, []);
  const move = (to: (index: number, count: number) => number) => {
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[to(at, all.length)]?.focus();
  };
  const choose = (item: MenuAction) => {
    if (item.disabled != null) return;
    item.run();
    close.current();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const k = event.key;
    // the menu's keys are its own: the canvas and the document shortcuts don't see them
    event.stopPropagation();
    if (k === "ArrowDown") move((i, n) => (i + 1) % n);
    else if (k === "ArrowUp") move((i, n) => (i <= 0 ? n - 1 : i - 1));
    else if (k === "Home") move(() => 0);
    else if (k === "End") move((_, n) => n - 1);
    else if (k === "Escape") close.current();
    else if (k === "Tab") close.current();
    else if (k === "Enter" || k === " ") {
      const index = buttons().indexOf(document.activeElement as HTMLElement);
      const item = items[index];
      if (item !== undefined) choose(item);
    } else return;
    event.preventDefault();
  };
  return createPortal(
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the menu role is interactive; keys are handled on the container
    <div
      ref={root}
      role="menu"
      className="context-menu"
      style={{ left: at.x, top: at.y }}
      onKeyDown={onKeyDown}
    >
      {items.map((item, i) => {
        const reason = item.disabled ?? null;
        const hint = `${base}-${i}`;
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className="context-menu-item"
            data-action={item.id}
            aria-disabled={reason === null ? undefined : true}
            aria-describedby={reason === null ? undefined : hint}
            title={reason ?? undefined}
            tabIndex={-1}
            onClick={() => choose(item)}
          >
            <span>{item.label}</span>
            {item.shortcut === undefined ? null : (
              <kbd className="context-menu-shortcut">{item.shortcut}</kbd>
            )}
            {reason === null ? null : (
              <span id={hint} className="visually-hidden">
                {reason}
              </span>
            )}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
