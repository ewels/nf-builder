// F-726, UX-80: what the site has, what stays in the repository, and Publishing.
import type { DocsDeclaration, DocsView } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { useReadOnly } from "../read-only/read-only-store";
import { PAGE_PATHS } from "../shell/page-files";
import { offeredMode, usePageMode } from "../views/page-modes";
import { DOCS_MODES, type ViewMode } from "../views/view-mode";
import { type DocsNav, docsStore, useDocs } from "./docs-store";

export const SECTIONS = [
  ["workflows", "Workflows"],
  ["processes", "Processes"],
  ["functions", "Functions"],
] as const;

export const declarationId = (d: DocsDeclaration): string =>
  `${d.place.path}#${d.kind}:${d.name ?? ""}`;

export const declarationName = (d: DocsDeclaration): string =>
  d.name ?? "Entry workflow";

const hasParameters = (view: DocsView): boolean =>
  view.schema === "unreadable" || view.groups.some((g) => g.params.length > 0);

/** The page shown: a section the site has no longer gives way to Overview. */
function shownPage(nav: DocsNav, view: DocsView | null): DocsNav["page"] {
  if (view === null) return nav.page;
  if (nav.page === "parameters" && !hasParameters(view)) return "overview";
  if (
    (nav.page === "workflows" ||
      nav.page === "processes" ||
      nav.page === "functions") &&
    view[nav.page].length === 0
  )
    return "overview";
  return nav.page;
}

/** What the page shows, for the page and its bar. */
export function useDocsPage() {
  const nav = useDocs((s) => s.nav);
  const result = useDocs((s) => s.result);
  const chosen = offeredMode(usePageMode(PAGE_PATHS.docs), DOCS_MODES);
  const readOnly = useReadOnly();
  const view = result === "refused" ? null : result;
  const page = shownPage(nav, view);
  const mode: ViewMode = page === "publishing" || readOnly ? "preview" : chosen;
  return { nav, view, page, mode, readOnly };
}

export function DocsNavigation({
  view,
  nav,
  page,
  missing,
}: {
  readonly view: DocsView | null;
  readonly nav: DocsNav;
  readonly page: DocsNav["page"];
  /** Publishing files that aren't there. */
  readonly missing: number;
}): JSX.Element {
  const repository = useId();
  const go = (next: DocsNav) => docsStore.getState().go(next);
  const item = (
    name: "overview" | "parameters" | "usage" | "output" | "publishing",
    label: string,
    note?: string,
  ) => (
    <li>
      <button
        type="button"
        className="docs-nav-item"
        aria-current={page === name ? "true" : undefined}
        onClick={() => go({ page: name })}
      >
        {label}
        {note === undefined ? null : (
          <span className="docs-nav-note">{note}</span>
        )}
      </button>
    </li>
  );
  return (
    <nav className="docs-nav" aria-label="Documentation">
      <ul>
        {item("overview", "Overview")}
        {view && hasParameters(view) ? item("parameters", "Parameters") : null}
        {SECTIONS.map(([name, label]) => {
          const list = view?.[name] ?? [];
          if (list.length === 0) return null;
          const picked = "item" in nav && page === name ? nav.item : null;
          return (
            <li key={name}>
              <button
                type="button"
                className="docs-nav-item"
                aria-current={
                  page === name && picked === null ? "true" : undefined
                }
                onClick={() => go({ page: name, item: null })}
              >
                {label}
              </button>
              {page === name ? (
                <ul className="docs-nav-sub">
                  {list.map((d) => (
                    <li key={declarationId(d)}>
                      <button
                        type="button"
                        className={
                          d.name === null
                            ? "docs-nav-item"
                            : "docs-nav-item mono"
                        }
                        aria-current={
                          picked === declarationId(d) ? "true" : undefined
                        }
                        onClick={() =>
                          go({ page: name, item: declarationId(d) })
                        }
                      >
                        {declarationName(d)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      <section aria-labelledby={repository}>
        <h3 id={repository}>In the repository, not on the site</h3>
        <ul>
          {item("usage", "Usage")}
          {item("output", "Output")}
        </ul>
      </section>
      <ul className="docs-nav-last">
        {item(
          "publishing",
          "Publishing",
          missing > 0 ? `${missing} missing` : undefined,
        )}
      </ul>
    </nav>
  );
}
