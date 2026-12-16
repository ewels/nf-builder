// The Changes tab's contents (F-411, UX-63, ADR 0120 point 2): the changed files grouped as Added, Modified and Deleted on the left, the
// selected file's diff on the right, and Commit and push…. Presentational: `ChangesPane` reads the stores (AR-31).
import type { ChangeList } from "@nf-builder/sources";
import { type JSX, type ReactNode, useEffect, useRef } from "react";
import { ActionIcon } from "../ui/action-icons";
import { type ChangeEntry, GROUPS } from "./changes-tab";

export type ChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "no-baseline" }
  | { readonly kind: "failed" }
  | {
      readonly kind: "ok";
      readonly changes: ChangeList;
      readonly count: number;
    };

export interface ChangesViewProps {
  readonly repo: string;
  readonly state: ChangesState;
  readonly selected: ChangeEntry | null;
  /** True while the selected row should take focus (opened from the dialog); `onFocused` reports that it did. */
  readonly focus: boolean;
  onFocused(): void;
  onRetry(): void;
  onSelect(path: string): void;
  onCommit(opener: HTMLElement): void;
  renderDiff(entry: ChangeEntry): ReactNode;
}

const plural = (n: number): string => `${n} ${n === 1 ? "change" : "changes"}`;

export function ChangesView(props: ChangesViewProps): JSX.Element {
  const { state, selected } = props;
  const list = useRef<HTMLDivElement>(null);
  const ready = state.kind === "ok";
  const { focus, onFocused } = props;
  // a pending focus puts the cursor on the selected row once the list has rendered (WCAG 2.4.3)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `focus` and `ready` are the triggers
  useEffect(() => {
    if (!focus) return;
    const row = list.current?.querySelector<HTMLElement>(
      '[aria-current="true"]',
    );
    if (row === null || row === undefined) return;
    row.focus();
    if (document.activeElement === row) onFocused();
  }, [focus, ready, selected?.path]);

  const title =
    state.kind === "ok" && state.count > 0
      ? `${plural(state.count)} to push to `
      : "Changes to push to ";
  const note =
    state.kind === "loading"
      ? "Checking the changes…"
      : state.kind === "no-baseline"
        ? "nf-builder hasn't compared this project with GitHub yet. Commit and push… checks it."
        : state.kind === "failed"
          ? "The changes couldn't be read."
          : state.count === 0
            ? "No changes to push"
            : plural(state.count);
  const heading = (
    <h2 className="changes-title">
      {title}
      <strong>{props.repo}</strong>
    </h2>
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
      <p
        role="status"
        className={
          state.kind === "ok" && state.count > 0
            ? "visually-hidden"
            : "muted changes-note"
        }
      >
        {note}
        {state.kind === "failed" ? (
          <>
            {" "}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={props.onRetry}
            >
              Retry
            </button>
          </>
        ) : null}
      </p>
      {state.kind !== "ok" || state.count === 0 ? null : (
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
