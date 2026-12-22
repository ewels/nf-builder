// The zoom steps of the Metro map page (F-716): one step per button press, clamped at both ends.
export const METRO_ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3] as const;

/** The next zoom step in `dir` from `z`; `z` itself at the ends. A value between steps goes to the nearest step beyond it. */
export function zoomStep(z: number, dir: 1 | -1): number {
  const steps: readonly number[] = METRO_ZOOMS;
  if (dir === 1) return steps.find((s) => s > z) ?? z;
  return [...steps].reverse().find((s) => s < z) ?? z;
}
