import type {
  DocsDeclaration,
  DocsField,
  DocsView,
} from "../../src/docs-view/types";
import { docsView } from "../../src/docs-view/view";
import { stateFor } from "../edit/helpers";

export const viewOf = async (files: Record<string, string>) =>
  docsView(await stateFor(files));

export const declaration = <T extends { readonly name: string | null }>(
  list: readonly T[],
  name: string | null,
): T => {
  const found = list.find((d) => d.name === name);
  if (!found) throw new Error(`no declaration ${name}`);
  return found;
};

export const declarationsOf = (view: DocsView): DocsDeclaration[] => [
  ...view.workflows,
  ...view.processes,
  ...view.functions,
];

export const fieldsOf = (d: DocsDeclaration): DocsField[] => [
  d.description,
  ...[...d.inputs, ...d.outputs].flatMap((r) => r.field ?? []),
];

/** Every field of the preview. */
export const allFields = (view: DocsView): DocsField[] => [
  ...[
    view.title,
    view.description,
    ...view.groups.flatMap((g) => [
      g.title,
      g.description,
      ...g.params.flatMap((p) => [p.description, p.helpText]),
    ]),
  ].flatMap((f) => f ?? []),
  ...declarationsOf(view).flatMap(fieldsOf),
];
