import { type FitViewOptions, useReactFlow } from "@xyflow/react";
import { type RefObject, useEffect } from "react";

/**
 * Fits the graph again when the host's size changes, as when a view-mode switch halves the pane (F-208, UX-27). The
 * first size report is the initial layout, which the canvas fits itself. Every later change re-fits, unless
 * the user has panned or zoomed this tab since its last fit: that viewport is theirs (F-319, UX-27).
 */
export function useRefitOnResize(
  host: RefObject<HTMLElement | null>,
  options: FitViewOptions,
  userSet: RefObject<boolean>,
): void {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const el = host.current;
    if (el === null) return;
    let first = true;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (userSet.current) return;
        void fitView(options);
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [host, fitView, options, userSet]);
}
