// A read-only answer of the engine about the whole project, such as what an action would add, for a page (F-720).
import type { EngineRefusal } from "@nf-builder/engine";
import { useEffect, useRef, useState } from "react";
import { onEngineChange } from "./engine-client";

export interface EnginePreview<T> {
  readonly plan: T | null;
  readonly error: string | null;
}

/** Reads once, then again after every change to the project. */
export function useEnginePreview<T extends object>(
  read: () => Promise<T | EngineRefusal>,
): EnginePreview<T> {
  const [state, setState] = useState<EnginePreview<T>>({
    plan: null,
    error: null,
  });
  const reader = useRef(read);
  useEffect(() => {
    let live = true;
    let asked = 0;
    const ask = () => {
      const mine = ++asked;
      const done = (next: EnginePreview<T>) => {
        if (live && mine === asked) setState(next);
      };
      reader.current().then(
        (answer) =>
          done(
            "ok" in answer
              ? { plan: null, error: answer.message }
              : { plan: answer, error: null },
          ),
        (failure: unknown) =>
          done({
            plan: null,
            error: failure instanceof Error ? failure.message : String(failure),
          }),
      );
    };
    ask();
    const stop = onEngineChange(ask);
    return () => {
      live = false;
      stop();
    };
  }, []);
  return state;
}
