import { type FitViewOptions, useReactFlow } from "@xyflow/react";
import { type RefObject, useEffect, useRef } from "react";

/**
 * Fits the graph again when the host's size changes (F-208, UX-27, ADR 0103). The first size report is the initial
 * layout, which the canvas fits itself. Every later change re-fits, unless the user has panned or zoomed this tab since
 * its last fit: that viewport is theirs (F-319, UX-27). A resize that follows a change of the tab's view mode, as when
 * Split halves the pane, fits plainly so every node stays inside it (F-710 step 4); any other resize (a banner going,
 * the problems panel, a column collapsing, the window) uses `fit`, which keeps the zoom at the floor.
 */
export function useRefitOnResize(
  host: RefObject<HTMLElement | null>,
  options: FitViewOptions,
  userSet: RefObject<boolean>,
  mode: string,
  fit: () => unknown,
): void {
  const { fitView } = useReactFlow();
  const modeNow = useRef(mode);
  modeNow.current = mode;
  const modeSeen = useRef(mode);
  const fitNow = useRef(fit);
  fitNow.current = fit;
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
      const switched = modeSeen.current !== modeNow.current;
      modeSeen.current = modeNow.current;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (userSet.current) return;
        if (switched) void fitView(options);
        else void fitNow.current();
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [host, fitView, options, userSet]);
}
