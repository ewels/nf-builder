// How long an output dragged over a node must stay on it before the canvas offers to add a port (F-320, UX-25).
import { useEffect, useState } from "react";

export const DROP_ADD_DELAY_MS = 1000;

/**
 * `target` once it has stayed the same, not null, for `delay` ms; null until then and as soon as it changes. A null
 * target (no node under the pointer, a handle close by, no drag) clears it.
 */
export function useDropDwell(
  target: string | null,
  delay: number = DROP_ADD_DELAY_MS,
): string | null {
  const [held, setHeld] = useState<string | null>(null);
  useEffect(() => {
    setHeld(null);
    if (target === null) return;
    const timer = setTimeout(() => setHeld(target), delay);
    return () => clearTimeout(timer);
  }, [target, delay]);
  return held === target ? held : null;
}
