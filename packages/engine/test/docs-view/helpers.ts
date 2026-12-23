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
