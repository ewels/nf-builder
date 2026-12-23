// F-726, UX-82, UX-85: a region's source in code, beside the preview on this page.
import { PAGE_PATHS } from "../shell/page-files";
import { choosePageMode } from "../views/page-modes";
import { docsStore } from "./docs-store";

export function openSource(place: {
  readonly path: string;
  readonly range: { readonly start: number; readonly end: number };
}): void {
  const { path, range } = place;
  docsStore.getState().show({ key: null, path, range });
  choosePageMode(PAGE_PATHS.docs, "split");
}
