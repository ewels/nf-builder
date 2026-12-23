// A tooltip for one focusable child (F-319, UX-21, WCAG 1.4.13): shown on hover after 500 ms and on focus at once,
// dismissed with Escape, and kept while the pointer is over it. It describes the child only when its text adds to the
// child's accessible name (a shortcut), so a screen reader doesn't hear the name twice.
import {
  cloneElement,
  type JSX,
  type ReactElement,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import "./ui.css";

const HOVER_DELAY_MS = 500;
const LEAVE_GRACE_MS = 150;

interface TooltipProps {
  readonly text: string;
  /** Appended as "(F)". */
  readonly shortcut?: string;
  readonly side?: "top" | "right" | "bottom";
  /** False when the child's own name already says the text, so the tooltip adds no `aria-describedby`. */
  readonly describe?: boolean;
  /** Hover delay in ms before it shows; 0 shows it synchronously on pointer enter. */
  readonly delay?: number;
  /** A click closes it, for a child that leads elsewhere: the tooltip would cover what it opened. */
  readonly closeOnClick?: boolean;
  readonly children: ReactElement<{
    "aria-label"?: string;
    "aria-describedby"?: string;
  }>;
}

export function Tooltip({
  text,
  shortcut,
  side = "top",
  describe = true,
  delay = HOVER_DELAY_MS,
  closeOnClick = false,
  children,
}: TooltipProps): JSX.Element {
  const id = useId();
  const [shown, setShown] = useState(false);
  const focused = useRef(false);
  const hovered = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  // Escape dismisses it wherever focus is, as a pointer-shown tooltip's focus is elsewhere (WCAG 1.4.13)
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShown(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown]);
  const label = shortcut === undefined ? text : `${text} (${shortcut})`;
  const named = !describe || children.props["aria-label"] === label;
  const enter = () => {
    hovered.current = true;
    clear();
    if (shown) return;
    if (delay <= 0) setShown(true);
    else timer.current = setTimeout(() => setShown(true), delay);
  };
  const leave = () => {
    hovered.current = false;
    clear();
    // a short grace lets the pointer travel from the child onto the tooltip
    timer.current = setTimeout(() => {
      if (!hovered.current && !focused.current) setShown(false);
    }, LEAVE_GRACE_MS);
  };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the child is a button, whose Enter and Space are clicks
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only listens for pointer, focus and Escape of its one child
    <span
      className="tooltip-anchor"
      onMouseEnter={enter}
      onMouseLeave={leave}
      // used: it closes, and only the pointer coming back or the focus returning opens it again
      onClick={() => {
        if (!closeOnClick) return;
        clear();
        setShown(false);
      }}
      onFocus={() => {
        focused.current = true;
        clear();
        setShown(true);
      }}
      onBlur={() => {
        focused.current = false;
        if (!hovered.current) setShown(false);
      }}
      onKeyDown={(event) => {
        // the tooltip took the key, so a popup or dialog around it doesn't close too
        if (event.key === "Escape" && shown) {
          setShown(false);
          event.stopPropagation();
        }
      }}
    >
      {cloneElement(
        children,
        shown && !named
          ? {
              "aria-describedby": [children.props["aria-describedby"], id]
                .filter(Boolean)
                .join(" "),
            }
          : {},
      )}
      {shown ? (
        <span
          role="tooltip"
          id={id}
          className="tooltip"
          data-side={side}
          onMouseEnter={enter}
          onMouseLeave={leave}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
