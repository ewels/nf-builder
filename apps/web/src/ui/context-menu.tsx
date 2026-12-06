// A popup menu (F-319, UX-70, QA-11): role=menu, Arrow keys, Home and End, Enter or Space, Escape. Disabled items stay
// focusable and say why. Focus returns to whatever opened it, and a click outside closes it.
import {
  Fragment,
  type JSX,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ActionIcon, type ActionIconName } from "./action-icons";
import "./ui.css";

export interface MenuAction {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly icon?: ActionIconName;
  /** A separator goes wherever the group changes from one item to the next. */
  readonly group?: string;
  readonly danger?: boolean;
  /** Present: the item is a radio choice (`menuitemradio`) and this is whether it is the current one. */
  readonly checked?: boolean;
  /** The reason the item can't run now; null or absent when it can. */
  readonly disabled?: string | null;
  /** Running it removes the thing the menu was opened on, so focus goes to `fallbackFocus`, not the opener. */
  readonly removes?: boolean;
  run(): void;
}

interface ContextMenuProps {
  readonly items: readonly MenuAction[];
  /** Where to open it, in viewport pixels; moved in if it would run off the screen. */
  readonly at: { readonly x: number; readonly y: number };
  /** The menu's accessible name. */
  readonly label?: string;
  readonly onClose: () => void;
  /** Where focus goes when the opener is gone, or an item removed it. */
  readonly fallbackFocus?: () => HTMLElement | null;
}

const MARGIN = 8;

const itemsOf = (root: HTMLElement | null): HTMLElement[] => [
  ...(root?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []),
];

export function ContextMenu({
  items,
  at,
  label = "Actions",
  onClose,
  fallbackFocus,
}: ContextMenuProps): JSX.Element {
  const base = useId();
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(
    document.activeElement as HTMLElement | null,
  );
  const removed = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  const fallback = useRef(fallbackFocus);
  fallback.current = fallbackFocus;
  const [position, setPosition] = useState(at);
  // kept inside the viewport once its size is known
  useLayoutEffect(() => {
    const box = root.current?.getBoundingClientRect();
    if (box === undefined) return;
    setPosition({
      x: Math.max(
        MARGIN,
        Math.min(at.x, window.innerWidth - box.width - MARGIN),
      ),
      y: Math.max(
        MARGIN,
        Math.min(at.y, window.innerHeight - box.height - MARGIN),
      ),
    });
  }, [at]);
  useEffect(() => {
    itemsOf(root.current)[0]?.focus();
    const away = (event: Event) => {
      if (!root.current?.contains(event.target as Node | null)) close.current();
    };
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      const back = opener.current;
      const target =
        !removed.current && back?.isConnected ? back : fallback.current?.();
      target?.focus();
    };
  }, []);
  const move = (to: (index: number, count: number) => number) => {
    const all = itemsOf(root.current);
    const index = all.indexOf(document.activeElement as HTMLElement);
    all[to(index, all.length)]?.focus();
  };
  const choose = (item: MenuAction) => {
    if (item.disabled != null) return;
    removed.current = item.removes === true;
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
    else if (k === "Escape" || k === "Tab") close.current();
    else if (k === "Enter" || k === " ") {
      const index = itemsOf(root.current).indexOf(
        document.activeElement as HTMLElement,
      );
      const item = items[index];
      if (item !== undefined) choose(item);
    } else return;
    event.preventDefault();
  };
  return createPortal(
    <div
      ref={root}
      role="menu"
      aria-label={label}
      className="context-menu"
      style={{ left: position.x, top: position.y }}
      onKeyDown={onKeyDown}
    >
      {items.map((item, i) => {
        const reason = item.disabled ?? null;
        const hint = `${base}-${i}`;
        const separate =
          i > 0 &&
          item.group !== undefined &&
          items[i - 1]?.group !== item.group;
        return (
          <Fragment key={item.id}>
            {separate ? <hr className="context-menu-separator" /> : null}
            {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is menuitemradio exactly when `checked` is set */}
            <button
              type="button"
              role={item.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={item.checked}
              className={`context-menu-item${item.danger === true ? " is-danger" : ""}`}
              data-action={item.id}
              aria-disabled={reason === null ? undefined : true}
              aria-describedby={reason === null ? undefined : hint}
              title={reason ?? undefined}
              tabIndex={-1}
              onClick={() => choose(item)}
            >
              {item.icon === undefined ? null : <ActionIcon name={item.icon} />}
              <span className="context-menu-label">{item.label}</span>
              {item.shortcut === undefined ? null : (
                <kbd className="context-menu-shortcut">{item.shortcut}</kbd>
              )}
              {reason === null ? null : (
                <span id={hint} className="visually-hidden">
                  {reason}
                </span>
              )}
            </button>
          </Fragment>
        );
      })}
    </div>,
    document.body,
  );
}
