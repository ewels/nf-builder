// What a registry module row and its drag carry, and what to tell the user after an insert (F-504, IO-32, UX-15).
/** The drag key of a registry module row: `registry:<name>`, such as `registry:nf-core/fastqc` (ADR 0060). */
export const registryItemKey = (name: string): string => `registry:${name}`;

/** The module name in a drag key, or null when the key isn't a registry module's. */
export function registryNameOf(key: string): string | null {
  return key.startsWith("registry:") && key.length > "registry:".length
    ? key.slice("registry:".length)
    : null;
}

/** Why a module the snapshot has no release of can't be inserted (F-504). */
export const liveOnlyReason = (name: string): string =>
  `${name} is only in the live registry; it can be inserted after the next snapshot.`;

/** Why a module the index gives no component name for can't be inserted (F-504). */
export const noComponentReason = (name: string): string =>
  `The registry doesn't say which name ${name} defines.`;
