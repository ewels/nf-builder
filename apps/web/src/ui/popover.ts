// Places a list under (or over) its trigger (F-707, QA-10). The list stays a DOM descendant of the control, so it is not
// inert inside a modal dialog; where the browser has the Popover API it is shown in the top layer, so no ancestor clips
// it, and otherwise it falls back to fixed positioning. It flips above when there is less room below, follows scrolling
// and resizing, and dismisses on a pointer press outside.
import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

const MARGIN = 8;
const MAX_HEIGHT = 320;
const MIN_USEFUL = 160;

export interface AnchoredPlacement {
  readonly style: CSSProperties;
  readonly placement: "below" | "above";
}

const HIDDEN: AnchoredPlacement = {
  style: { position: "fixed" },
  placement: "below",
};

export function useAnchoredPopup(
  anchor: RefObject<HTMLElement | null>,
  popup: RefObject<HTMLElement | null>,
  open: boolean,
  onDismiss: () => void,
  options: {
    matchWidth?: boolean;
    offset?: number;
    /** Line the popup's right edge up with the anchor's (a menu under a button at the right). */
    align?: "start" | "end";
    maxHeight?: number;
  } = {},
): AnchoredPlacement {
  const {
    matchWidth = true,
    offset = 4,
    align = "start",
    maxHeight = MAX_HEIGHT,
  } = options;
  const [placed, setPlaced] = useState<AnchoredPlacement>(HIDDEN);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  const place = useCallback(() => {
    const a = anchor.current;
    const p = popup.current;
    if (!a || !p) return;
    const rect = a.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - offset - MARGIN;
    const above = rect.top - offset - MARGIN;
    const wanted = Math.min(p.scrollHeight || maxHeight, maxHeight);
    const flip = below < Math.min(wanted, MIN_USEFUL) && above > below;
    const style: CSSProperties = {
      position: "fixed",
      ...(align === "end"
        ? { right: Math.max(MARGIN, window.innerWidth - rect.right) }
        : { left: Math.max(MARGIN, rect.left) }),
      ...(flip
        ? { bottom: window.innerHeight - rect.top + offset }
        : { top: rect.bottom + offset }),
      ...(matchWidth ? { minWidth: rect.width } : {}),
      maxHeight: Math.max(80, Math.min(maxHeight, flip ? above : below)),
    };
    setPlaced((prev) =>
      prev.placement === (flip ? "above" : "below") &&
      JSON.stringify(prev.style) === JSON.stringify(style)
        ? prev
        : { style, placement: flip ? "above" : "below" },
    );
  }, [anchor, popup, matchWidth, offset, align, maxHeight]);

  useLayoutEffect(() => {
    const el = popup.current;
    if (!el || !open) return;
    if (typeof el.showPopover === "function") {
      try {
        el.showPopover();
      } catch {
        // already showing
      }
    }
    place();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (anchor.current?.contains(target) || el.contains(target)))
        return;
      dismiss.current();
    };
    // a scroll of the page around the list closes it, as a native list does; its own scrolling doesn't
    const openedAt = performance.now();
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && el.contains(target)) return;
      // the scroll that brings a just-focused field into view isn't the user's
      if (performance.now() - openedAt < 300) {
        place();
        return;
      }
      dismiss.current();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", onPointerDown, true);
      if (typeof el.hidePopover === "function") {
        try {
          el.hidePopover();
        } catch {
          // already hidden
        }
      }
    };
  }, [open, anchor, popup, place]);

  return placed;
}
