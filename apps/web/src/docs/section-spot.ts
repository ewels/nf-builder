// F-726, UX-85: the file the code shows before any field of a section is used.
import type { DocsView } from "@nf-builder/engine";
import { PAGE_PATHS } from "../shell/page-files";
import { declarationId } from "./docs-nav";
import type { DocsNav, DocsSpot } from "./docs-store";

const whole = (path: string): DocsSpot => ({ key: null, path, range: null });

export function sectionSpot(
  page: DocsNav["page"],
  view: DocsView,
  nav: DocsNav,
): DocsSpot {
  switch (page) {
    case "usage":
      return whole("docs/usage.md");
    case "output":
      return whole("docs/output.md");
    case "parameters":
      return whole(PAGE_PATHS.params);
    case "workflows":
    case "processes":
    case "functions": {
      const picked = "item" in nav ? nav.item : null;
      const found = view[page].find((d) => declarationId(d) === picked);
      if (found) return { key: null, ...found.description.place };
      const first = view[page][0];
      if (first) return whole(first.place.path);
      break;
    }
  }
  return whole(view.readme ?? (view.title ? PAGE_PATHS.params : "main.nf"));
}
