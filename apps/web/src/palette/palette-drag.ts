import { paletteAction } from "@nf-builder/engine";

// What a palette drag carries (F-301, UX-15). A custom type, so the Files drop guard (F-210), which acts on drags with
// `Files`, never takes it, and a file dragged over the canvas is never taken for a palette item.
export const PALETTE_MIME = "application/x-nf-builder-palette";

/**
 * A second type an operator's drag also carries: the key can't be read before the drop, but the types can, so the canvas
 * knows over an edge that an operator is coming (F-308, UX-15).
 */
export const OPERATOR_MIME = "application/x-nf-builder-operator";

/** Whether a palette key is a core or plugin operator. */
export function isOperatorKey(key: string): boolean {
  const action = paletteAction({ key });
  return (
    action?.kind === "operator" ||
    (action?.kind === "plugin" && action.item === "operator")
  );
}

export function writePaletteDrag(dt: DataTransfer, key: string): void {
  dt.setData(PALETTE_MIME, key);
  if (isOperatorKey(key)) dt.setData(OPERATOR_MIME, key);
  dt.effectAllowed = "copy";
}

/** True while an operator is dragged (F-308). */
export function hasOperatorDrag(dt: DataTransfer): boolean {
  return [...dt.types].includes(OPERATOR_MIME);
}

/** True while a palette item is dragged (the data itself can't be read before the drop). */
export function hasPaletteDrag(dt: DataTransfer): boolean {
  return [...dt.types].includes(PALETTE_MIME);
}

export function readPaletteDrag(dt: DataTransfer): string | null {
  if (!hasPaletteDrag(dt)) return null;
  const key = dt.getData(PALETTE_MIME);
  return key === "" ? null : key;
}
