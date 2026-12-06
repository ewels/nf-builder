// The problems panel's severity and text filter (F-717, UX-03). Pure; keeps the groups' order.
import type { ProblemGroup } from "./types";

export type SeverityFilter = "all" | "error" | "warning";

export interface ProblemFilter {
  readonly severity: SeverityFilter;
  readonly text: string;
}

export const NO_FILTER: ProblemFilter = { severity: "all", text: "" };

/** Keeps a group's order and drops groups left empty. Text matches message, path and code, case-insensitive, trimmed. */
export function filterProblemGroups(
  groups: readonly ProblemGroup[],
  filter: ProblemFilter,
): ProblemGroup[] {
  const text = filter.text.trim().toLowerCase();
  if (filter.severity === "all" && text === "") return [...groups];
  const out: ProblemGroup[] = [];
  for (const g of groups) {
    const diagnostics = g.diagnostics.filter(
      (d) =>
        (filter.severity === "all" || d.severity === filter.severity) &&
        (text === "" ||
          d.message.toLowerCase().includes(text) ||
          d.path.toLowerCase().includes(text) ||
          d.code.toLowerCase().includes(text)),
    );
    if (diagnostics.length > 0) out.push({ ...g, diagnostics });
  }
  return out;
}
