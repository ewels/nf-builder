// The Commit and push dialog (F-409, IO-17, UX-63, ADR 0113 point 6): the changes, where they will go, the commit message, progress and
// the result. Presentational: `PushDialogHost` (push-dialog-host.tsx) reads the stores and drives the push (AR-31).
import {
  firstFreeBranch,
  type PushResult,
  type PushStep,
} from "@nf-builder/sources/github";
import { type JSX, type ReactNode, useId, useState } from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import type { PushPreparation } from "./push-flow";
import type { PushProblem } from "./push-messages";

type ChangeKind = "added" | "modified" | "deleted";

export type PushPhase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly prep: PushPreparation }
  | {
      readonly kind: "pushing";
      readonly step: PushStep;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly kind: "done";
      readonly result: PushResult;
      /** Why the push couldn't be recorded locally, when it couldn't. */
      readonly unrecorded: string | null;
    }
  | {
      readonly kind: "failed";
      readonly problem: PushProblem;
      readonly prep: PushPreparation | null;
    };

export interface PushDialogProps {
  readonly repo: string;
  readonly phase: PushPhase;
  readonly signedIn: boolean;
  readonly message: string;
  /** The date the previewed branch name uses; default now. */
  readonly previewDate?: Date;
  onMessage(text: string): void;
  onPush(): void;
  /** Checks the branch again. */
  onRefresh(): void;
  onSignIn(opener: HTMLElement): void;
  /** Opens the GitHub account dialog (F-410: the header control no longer does, for a linked project). */
  onAccount?(opener: HTMLElement): void;
  onClose(): void;
  /** F-411: the diff of the selected path. */
  renderDiff?(entry: {
    readonly path: string;
    readonly change: ChangeKind;
  }): ReactNode;
}

const GROUPS: readonly {
  readonly change: ChangeKind;
  readonly label: string;
}[] = [
  { change: "added", label: "Added" },
  { change: "modified", label: "Modified" },
  { change: "deleted", label: "Deleted" },
];

const STEP_TEXT = (step: PushStep, done: number, total: number): string => {
  switch (step) {
    case "blobs":
      return `Creating ${done} of ${total} files…`;
    case "tree":
      return "Creating the tree…";
    case "commit":
      return "Creating the commit…";
    case "ref":
      return "Updating the branch…";
  }
};

function targetText(prep: PushPreparation, date: Date): string | null {
  const target = prep.check?.target;
  if (target === undefined) return null;
  if (target.kind === "branch") return `Pushes to ${target.branch}.`;
  const name = prep.preview ?? firstFreeBranch([], date);
  switch (target.reason) {
    case "moved":
      return `${target.compareBase} has moved on GitHub since this project last matched it. A new branch, ${name}, will be created so you can open a pull request.`;
    case "branch-gone":
      return `${prep.check?.branch ?? "The branch"} no longer exists on GitHub. A new branch, ${name}, will be created so you can open a pull request.`;
    case "not-a-branch":
      return "This project was imported at a tag or commit, so a new branch will be created.";
  }
}

function Changes(props: {
  readonly prep: PushPreparation;
  readonly selected: { path: string; change: ChangeKind } | null;
  onSelect(entry: { path: string; change: ChangeKind } | null): void;
  readonly selectable: boolean;
}): JSX.Element {
  const { changes } = props.prep;
  return (
    <div className="push-changes">
      {GROUPS.map(({ change, label }) => {
        const paths = changes[change];
        if (paths.length === 0) return null;
        return (
          <section key={change} className="push-group">
            <h3>{`${label} (${paths.length})`}</h3>
            <ul>
              {paths.map((path) => (
                <li key={path}>
                  {props.selectable ? (
                    <button
                      type="button"
                      className="btn btn-ghost push-path"
                      aria-pressed={props.selected?.path === path}
                      onClick={() =>
                        props.onSelect(
                          props.selected?.path === path
                            ? null
                            : { path, change },
                        )
                      }
                    >
                      {path}
                    </button>
                  ) : (
                    <span className="push-path">{path}</span>
                  )}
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

export function PushDialog(props: PushDialogProps): JSX.Element {
  const modal = useModal(props.onClose);
  const ids = useId();
  const titleId = `${ids}-title`;
  const messageId = `${ids}-message`;
  const [selected, setSelected] = useState<{
    path: string;
    change: ChangeKind;
  } | null>(null);
  const close = () => modal.ref.current?.close();
  const { phase } = props;
  const prep =
    phase.kind === "ready"
      ? phase.prep
      : phase.kind === "failed"
        ? phase.prep
        : null;
  const empty = props.message.trim() === "";
  const canPush =
    prep !== null && prep.check !== null && prep.count > 0 && !empty;

  let status = "";
  if (phase.kind === "loading") status = "Checking the changes…";
  else if (phase.kind === "pushing")
    status = STEP_TEXT(phase.step, phase.done, phase.total);
  else if (phase.kind === "done")
    status = phase.result.created
      ? `Pushed to the new branch ${phase.result.branch}.`
      : `Pushed to ${phase.result.branch}.`;

  const problem =
    phase.kind === "failed"
      ? phase.problem
      : phase.kind === "ready"
        ? phase.prep.checkProblem
        : null;
  const retry = () => {
    if (phase.kind === "failed" && phase.prep?.check) props.onPush();
    else props.onRefresh();
  };
  const signInButton = (cls: string) => (
    <button
      className={cls}
      type="button"
      onClick={(event) => props.onSignIn(event.currentTarget)}
    >
      Sign in to GitHub…
    </button>
  );

  const target =
    prep !== null ? targetText(prep, props.previewDate ?? new Date()) : null;
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={props.onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Commit and push"
        closeDisabled={phase.kind === "pushing"}
      />
      <div className="dialog-body">
        <p>
          Repository <strong>{props.repo}</strong>
          {props.onAccount ? (
            <>
              {" "}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={phase.kind === "pushing"}
                onClick={(event) => props.onAccount?.(event.currentTarget)}
              >
                GitHub account…
              </button>
            </>
          ) : null}
        </p>
        <p
          role="status"
          className={status === "" ? "visually-hidden" : undefined}
        >
          {status}
        </p>
        {phase.kind === "done" ? (
          <>
            {phase.unrecorded !== null ? (
              <p className="dialog-warning">
                {`Pushed, but nf-builder couldn't record it: ${phase.unrecorded} The next push will go to a new branch.`}
              </p>
            ) : null}
            {phase.result.fellBack ? (
              <p className="muted">
                The branch moved on GitHub while pushing, so the commit went to
                a new branch.
              </p>
            ) : null}
            <p className="push-links">
              <a href={phase.result.commitUrl} target="_blank" rel="noreferrer">
                View the commit on GitHub
              </a>
              {phase.result.compareUrl !== null ? (
                <>
                  {" "}
                  <a
                    href={phase.result.compareUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open a pull request on GitHub
                  </a>
                </>
              ) : null}
            </p>
          </>
        ) : null}
        {prep !== null && phase.kind !== "done" ? (
          <>
            {target !== null ? (
              <p>
                {target}{" "}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={props.onRefresh}
                >
                  Refresh
                </button>
              </p>
            ) : null}
            {prep.adopted ? (
              <p className="muted">
                {`Changes are compared with commit ${prep.source.sha.slice(0, 7)}. Files deleted before nf-builder tracked changes aren't included.`}
              </p>
            ) : null}
            {prep.count === 0 ? (
              <p className="muted">There are no changes to push.</p>
            ) : null}
            <Changes
              prep={prep}
              selected={selected}
              onSelect={setSelected}
              selectable={props.renderDiff !== undefined}
            />
            {selected !== null ? props.renderDiff?.(selected) : null}
            <label className="dialog-field" htmlFor={messageId}>
              <span>Commit message</span>
              <textarea
                id={messageId}
                rows={4}
                value={props.message}
                disabled={phase.kind === "pushing"}
                spellCheck
                onChange={(event) => props.onMessage(event.target.value)}
              />
            </label>
          </>
        ) : null}
        {problem !== null ? (
          <div className="dialog-error" role="alert">
            <p>
              <strong>{problem.title}</strong>
            </p>
            <p>{problem.message}</p>
            <p>
              {problem.retry ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={retry}
                >
                  Retry
                </button>
              ) : null}{" "}
              {problem.signIn ? signInButton("btn btn-secondary") : null}
            </p>
          </div>
        ) : null}
      </div>
      <DialogFooter>
        {phase.kind === "done" ? (
          <button className="btn btn-primary" type="button" onClick={close}>
            Close
          </button>
        ) : (
          <>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={phase.kind === "pushing"}
              onClick={close}
            >
              Cancel
            </button>
            {props.signedIn ? (
              <button
                className="btn btn-primary"
                type="button"
                disabled={!canPush}
                onClick={props.onPush}
              >
                Commit and push
              </button>
            ) : (
              signInButton("btn btn-primary")
            )}
          </>
        )}
      </DialogFooter>
    </dialog>
  );
}
