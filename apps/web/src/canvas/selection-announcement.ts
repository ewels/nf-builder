// What the canvas's live region says when the selection changes (UX-26, QA-11, F-701): assistive technology hears the
// result of a selection made with the keyboard. Pure: labels are passed in.

/** The sentence for a selection of nodes, or of one edge (which wins), or none. */
export function selectionMessage(
  selection: readonly string[],
  labelOf: (id: string) => string,
  edge: { readonly source: string; readonly target: string } | null,
): string {
  if (edge !== null)
    return `Channel ${labelOf(edge.source)} to ${labelOf(edge.target)} selected`;
  const [first] = selection;
  if (first === undefined) return "Selection cleared";
  return selection.length === 1
    ? `${labelOf(first)} selected`
    : `${selection.length} nodes selected`;
}
