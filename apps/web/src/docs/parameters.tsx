// F-726, UX-80: the schema's groups and params, each with its description and help text where the site shows them.
import type { DocsGroup, DocsParam, DocsView } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { PAGE_PATHS } from "../shell/page-files";
import { LazyField } from "./lazy-field";
import { openSource } from "./open-source";
import { OffSite, SourceLink, UNSHOWN } from "./source-link";

function Param({ param }: { readonly param: DocsParam }): JSX.Element {
  const heading = useId();
  const name = `--${param.name}`;
  return (
    <section className="docs-param" aria-labelledby={heading}>
      <h5 id={heading} className="mono">
        {name}
      </h5>
      <ul className="docs-facts">
        {param.type ? <li className="mono">{param.type}</li> : null}
        {param.default === null ? null : (
          <li>
            Default <code>{param.default}</code>
          </li>
        )}
        {param.pattern === null ? null : (
          <li>
            Pattern <code>{param.pattern}</code>
          </li>
        )}
        {param.required ? <li>Required</li> : null}
        {param.hidden ? <li>Hidden</li> : null}
      </ul>
      {param.description.locked ? (
        <p className="docs-note">{param.description.locked}</p>
      ) : null}
      <LazyField
        field={param.description}
        label={`Description of ${name}`}
        placeholder={`Describe ${param.name}…`}
      />
      <div className="docs-help">
        <span className="docs-label" aria-hidden="true">
          Help text
        </span>
        <LazyField
          field={param.helpText}
          label={`Help text of ${name}`}
          placeholder="Add help text…"
        />
      </div>
      <SourceLink {...param.place} />
    </section>
  );
}

function Group({ group }: { readonly group: DocsGroup }): JSX.Element {
  const heading = useId();
  return (
    <section className="docs-section" aria-labelledby={heading}>
      {group.title ? (
        <>
          <h4 id={heading} className="visually-hidden">
            {group.heading}
          </h4>
          <div className="docs-group-title">
            <LazyField
              field={group.title}
              label={`Title of ${group.heading}`}
              placeholder={group.heading}
            />
          </div>
        </>
      ) : (
        <h4 id={heading} className="docs-h2">
          {group.heading}
        </h4>
      )}
      {group.description ? (
        <div className="docs-group-about">
          <LazyField
            field={group.description}
            label={`Description of ${group.heading}`}
            placeholder="Describe this group…"
          />
          {group.description.onSite ? null : <OffSite reason={UNSHOWN} />}
        </div>
      ) : null}
      {group.params.map((p) => (
        <Param key={p.name} param={p} />
      ))}
    </section>
  );
}

export function Parameters({ view }: { readonly view: DocsView }): JSX.Element {
  return (
    <>
      <h3 className="docs-h1">Parameters</h3>
      {view.schema === "unreadable" ? (
        <p className="docs-note">
          {PAGE_PATHS.params} can't be read.{" "}
          <button
            type="button"
            className="btn btn-link"
            onClick={() =>
              openSource({
                path: PAGE_PATHS.params,
                range: { start: 0, end: 0 },
              })
            }
          >
            Open code
          </button>
        </p>
      ) : (
        view.groups
          .filter((g) => g.params.length > 0)
          .map((g) => <Group key={g.key ?? ""} group={g} />)
      )}
    </>
  );
}
