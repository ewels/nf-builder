// The changed files of the GitHub page (F-722, F-411, UX-63): grouped as Added, Modified and Deleted, the chosen one marked.
// Presentational (AR-31).
import type { ChangeList } from "@nf-builder/sources";
import type { JSX } from "react";
import { type ChangeEntry, GROUPS } from "./change-entries";

export type ChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "no-baseline" }
  | { readonly kind: "failed" }
  | {
      readonly kind: "ok";
      readonly changes: ChangeList;
      readonly count: number;
    };

export function ChangesList(props: {
  readonly changes: ChangeList;
  readonly selected: ChangeEntry | null;
  onSelect(path: string): void;
}): JSX.Element {
  const { changes, selected } = props;
  return (
    <div className="github-list">
      {GROUPS.map(({ change, label }) => {
        const paths = changes[change];
        if (paths.length === 0) return null;
        return (
          <section key={change} className="github-group">
            <h3>{`${label} (${paths.length})`}</h3>
            <ul>
              {paths.map((path) => (
                <li key={path}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm github-path"
                    aria-current={selected?.path === path ? "true" : undefined}
                    onClick={() => props.onSelect(path)}
                  >
                    {path}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {changes.managed.length > 0 ? (
        <p className="muted">Layout (canvas positions)</p>
      ) : null}
    </div>
  );
}
