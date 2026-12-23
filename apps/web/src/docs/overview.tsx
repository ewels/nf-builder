// F-726, UX-80: the site's first page: the schema's title and description, then the README.
import type { DocsView } from "@nf-builder/engine";
import type { JSX } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { PAGE_PATHS } from "../shell/page-files";
import { pageStore } from "../shell/page-store";
import { docsStore } from "./docs-store";
import { FieldEditor } from "./field-editor";
import { FileEditor } from "./file-editor";
import { readmeStart } from "./site-readme";
import { SourceLink } from "./source-link";

const BOM = "\uFEFF";

/** `readmeStart` in the editor's terms, which don't count a byte order mark. */
const offSite = (text: string): number =>
  readmeStart(text) - (text.startsWith(BOM) ? 1 : 0);

const NO_HEADING =
  "The site leaves out this README because it has no level 1 heading (a line starting with #).";

function note(text: string): string | null {
  const start = readmeStart(text);
  if (start === 0) return null;
  // all of it can also be left out because nothing follows the title
  return start === text.length && !/^\s*# |<h1/im.test(text)
    ? NO_HEADING
    : "The site leaves out the title and badges.";
}

function Readme({ path }: { readonly path: string }): JSX.Element {
  return (
    <>
      <SourceLink path={path} />
      <FileEditor path={path} label="README" offSite={offSite} note={note} />
    </>
  );
}

export function Overview({ view }: { readonly view: DocsView }): JSX.Element {
  const readme = useWorkspace((s) =>
    s.summary?.files.some((f) => f.path === view.readme) === true
      ? view.readme
      : null,
  );
  return (
    <>
      {view.title && view.description ? (
        <>
          <h3 className="visually-hidden">{view.heading}</h3>
          <div className="docs-title">
            <FieldEditor
              field={view.title}
              label="Pipeline title"
              placeholder="Title of the site…"
            />
          </div>
          <FieldEditor
            field={view.description}
            label="Pipeline description"
            placeholder="Describe the pipeline…"
          />
          <SourceLink path={PAGE_PATHS.params} />
        </>
      ) : (
        <>
          <h3 className="docs-h1">{view.heading}</h3>
          <p className="docs-note">
            {view.schema === "unreadable" ? (
              <>
                {PAGE_PATHS.params} can't be read, so its title and description
                aren't shown.
              </>
            ) : (
              <>
                The title comes from <code>manifest.name</code>.{" "}
                <button
                  type="button"
                  className="btn btn-link"
                  onClick={() => pageStore.getState().open("config")}
                >
                  Open Config
                </button>
              </>
            )}
          </p>
        </>
      )}
      <section className="docs-section" aria-label="README">
        {readme === null ? (
          <p className="docs-note">
            There is no README.md, so the site has no introduction.{" "}
            <button
              type="button"
              className="btn btn-link"
              onClick={() => docsStore.getState().go({ page: "publishing" })}
            >
              Open Publishing
            </button>
          </p>
        ) : (
          <Readme path={readme} />
        )}
      </section>
    </>
  );
}
