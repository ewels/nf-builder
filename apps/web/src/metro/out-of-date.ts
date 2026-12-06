// Whether the metro map was edited by hand and the entry workflow has changed since (F-607, FI-52): the problems
// store holds the `metro-out-of-date` diagnostic, whose fix is Regenerate (F-716).
import { useProblems } from "../problems/problems-store";

export const useMetroOutOfDate = (): boolean =>
  useProblems((s) =>
    s.diagnostics.some((d) => d.action?.kind === "regenerateMetroMap"),
  );
