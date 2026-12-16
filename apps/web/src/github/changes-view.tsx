// The Changes tab's contents (F-411, UX-63, ADR 0117 point 14): the changed files grouped as Added, Modified and Deleted on the left, the
// selected file's diff on the right, and Commit and push…. Presentational: `ChangesPane` reads the stores (AR-31).
import type { ChangeList } from "@nf-builder/sources";
import { type JSX, type ReactNode, useEffect, useRef } from "react";
import { ActionIcon } from "../ui/action-icons";
import { type ChangeEntry, GROUPS } from "./changes-tab";

export type ChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "no-baseline" }
  | {
      readonly kind: "ok";
      readonly changes: ChangeList;
      readonly count: number;
    };

export interface ChangesViewProps {
  readonly repo: string;
  readonly state: ChangesState;
  readonly selected: ChangeEntry | null;
  /** Rises when the selected row should take focus (opened from the dialog). */
  readonly focus: number;
  onSelect(path: string): void;
  onCommit(opener: HTMLElement): void;
  renderDiff(entry: ChangeEntry): ReactNode;
}

const plural = (n: number): string => `${n} ${n === 1 ? "change" : "changes"}`;

export function ChangesView(props: ChangesViewProps): JSX.Element {
  const { state, selected } = props;
  const list = useRef<HTMLDivElement>(null);
  const focused = useRef(0);
  const ready = state.kind === "ok";
  // a rise in `focus` puts the cursor on the selected row, once the list has rendered (WCAG 2.4.3)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `focus` and `ready` are the triggers
  useEffect(() => {
    if (props.focus <= focused.current) return;
    const row = list.current?.querySelector<HTMLElement>(
      '[aria-current="true"]',
    );
    if (row === null || row === undefined) return;
    focused.current = props.focus;
    row.focus();
  }, [props.focus, ready, selected?.path]);

  const heading =
    state.kind === "ok" && state.count > 0 ? (
      <p className="changes-title">
        {`${plural(state.count)} to push to `}
        <strong>{props.repo}</strong>
      </p>
    ) : (
      <p className="changes-title">
        Changes to push to <strong>{props.repo}</strong>
      </p>
    );
  return (
    <div className="changes">
      <div className="changes-head">
        {heading}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={(event) => props.onCommit(event.currentTarget)}
        >
          <ActionIcon name="sync" />
          Commit and push…
        </button>
      </div>
      {state.kind === "loading" ? (
        <p className="muted changes-note" role="status">
          Checking the changes…
        </p>
      ) : state.kind === "no-baseline" ? (
        <p className="muted changes-note">
          nf-builder hasn't compared this project with GitHub yet. Commit and
          push… checks it.
        </p>
      ) : state.count === 0 ? (
        <p className="muted changes-note">No changes to push</p>
      ) : (
        <div className="changes-body">
          <div className="changes-list" ref={list}>
            {GROUPS.map(({ change, label }) => {
              const paths = state.changes[change];
              if (paths.length === 0) return null;
              return (
                <section key={change} className="push-group">
                  <h3>{`${label} (${paths.length})`}</h3>
                  <ul>
                    {paths.map((path) => (
                      <li key={path}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm changes-path"
                          aria-current={
                            selected?.path === path ? "true" : undefined
                          }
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
            {state.changes.managed.length > 0 ? (
              <p className="muted">Layout (canvas positions)</p>
            ) : null}
          </div>
          <div className="changes-diff">
            {selected !== null ? (
              <>
                <p className="changes-file">{selected.path}</p>
                {props.renderDiff(selected)}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
