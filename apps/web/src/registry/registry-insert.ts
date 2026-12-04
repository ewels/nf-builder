// What a registry module row and its drag carry, and what to tell the user after an insert (F-504, IO-32, UX-15).
import type { PaletteAddOutcome } from "../canvas/canvas-store";

/** The drag key of a registry module row: `registry:<name>`, such as `registry:nf-core/fastqc` (ADR 0060). */
export const registryItemKey = (name: string): string => `registry:${name}`;

/** The module name in a drag key, or null when the key isn't a registry module's. */
export function registryNameOf(key: string): string | null {
  return key.startsWith("registry:") && key.length > "registry:".length
    ? key.slice("registry:".length)
    : null;
}

/** The toast for an insert: the summary, or the reason it was refused. */
export const insertMessage = (outcome: PaletteAddOutcome): string =>
  outcome.ok ? outcome.summary : outcome.message;
