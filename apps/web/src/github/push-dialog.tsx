// The Commit and push dialog (F-409, IO-17, UX-63, ADR 0113 point 6): the changes, where they will go, the commit message, progress and
// the result. Presentational: `PushDialogHost` (push-dialog-host.tsx) reads the stores and drives the push (AR-31).
import type { PushStep } from "@nf-builder/sources/github";
import { type JSX, type RefObject, useEffect, useId, useRef } from "react";
import { useModal } from "../project/project-dialogs";
import { CheckIcon, RefreshIcon } from "../shell/icons";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { GROUPS } from "./changes-tab";
import {
  branchOptionProblem,
  canFastForward,
  choiceProblem,
  importedBranch,
  type PushPreparation,
} from "./push-flow";
import { type PushPhase, prepOf } from "./push-phase";

export interface PushDialogProps {
  readonly repo: string;
  readonly phase: PushPhase;
  readonly signedIn: boolean;
  /** The commit message's first line (required) and the extended description (optional). */
  readonly subject: string;
  readonly description: string;
  /** Where the push goes (F-409): the imported branch, or a new branch named `branchName`. */
  readonly target: "branch" | "new-branch";
  readonly branchName: string;
  onTarget(target: "branch" | "new-branch"): void;
  onBranchName(name: string): void;
  onSubject(text: string): void;
  onDescription(text: string): void;
  onPush(): void;
  /** Checks the branch again. */
  onRefresh(): void;
  onSignIn(opener: HTMLElement): void;
  /** Opens the GitHub account dialog (F-410: the header control no longer does, for a linked project). */
  onAccount?(opener: HTMLElement): void;
  onClose(): void;
  /** F-411: a changed path was chosen; the host closes the dialog and shows it in the Changes tab (ADR 0117 point 14). */
  onShowChange?(path: string): void;
}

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

function PushTo(props: {
  readonly prep: PushPreparation;
  readonly target: "branch" | "new-branch";
  readonly branchName: string;
  readonly disabled: boolean;
  /** The name is taken: mark the field and say why. */
  readonly nameTaken: boolean;
  /** The id of the alert that says the name is taken. */
  readonly takenId: string;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  onTarget(target: "branch" | "new-branch"): void;
  onBranchName(name: string): void;
}): JSX.Element {
  const ids = useId();
  const { prep } = props;
  const imported = importedBranch(prep);
  const fastForward = canFastForward(prep);
  const why = branchOptionProblem(prep);
  const nameProblem =
    props.target === "new-branch"
      ? choiceProblem(prep, { kind: "new-branch", name: props.branchName })
      : null;
  const problemId = `${ids}-problem`;
  const whyId = `${ids}-why`;
  const describedBy =
    [
      nameProblem === null ? null : problemId,
      props.nameTaken ? props.takenId : null,
    ]
      .filter((id) => id !== null)
      .join(" ") || undefined;
  return (
    <fieldset className="push-target" disabled={props.disabled}>
      <legend>Push to</legend>
      <label>
        <input
          type="radio"
          name={`${ids}-target`}
          checked={props.target === "branch"}
          disabled={!fastForward}
          aria-describedby={why === null ? undefined : whyId}
          onChange={() => props.onTarget("branch")}
        />{" "}
        Commit directly to the{" "}
        {imported === null ? "imported" : <code>{imported}</code>} branch
      </label>
      {why !== null ? (
        <p className="dialog-error" id={whyId}>
          {why}
        </p>
      ) : null}
      <label>
        <input
          type="radio"
          name={`${ids}-target`}
          checked={props.target === "new-branch"}
          onChange={() => props.onTarget("new-branch")}
        />{" "}
        Create a new branch for this commit and start a pull request
      </label>
      {props.target === "new-branch" ? (
        <>
          <label className="dialog-field" htmlFor={`${ids}-name`}>
            <span>Branch name</span>
            <input
              id={`${ids}-name`}
              ref={props.inputRef}
              type="text"
              value={props.branchName}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={nameProblem !== null || props.nameTaken}
              aria-describedby={describedBy}
              onChange={(event) => props.onBranchName(event.target.value)}
            />
          </label>
          {nameProblem !== null ? (
            <p className="dialog-error" id={problemId}>
              {nameProblem}
            </p>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}

function Changes(props: {
  readonly prep: PushPreparation;
  /** Called with the chosen path; the paths are plain text without it. */
  onShow?(path: string): void;
  readonly disabled: boolean;
  /** The id of the hint the path buttons point to. */
  readonly hintId: string;
}): JSX.Element {
  const { changes } = props.prep;
  const { onShow } = props;
  const list = (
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
                  {onShow !== undefined ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm push-path"
                      disabled={props.disabled}
                      aria-describedby={props.hintId}
                      onClick={() => onShow(path)}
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
  // the hint sits below the scrolling list, so a long list never hides it
  return (
    <>
      {list}
      {onShow !== undefined ? (
        <p className="muted push-hint" id={props.hintId}>
          Choose a file to see its diff in the Changes tab.
        </p>
      ) : null}
    </>
  );
}

export function PushDialog(props: PushDialogProps): JSX.Element {
  const modal = useModal(props.onClose);
  const ids = useId();
  const titleId = `${ids}-title`;
  const subjectId = `${ids}-subject`;
  const descriptionId = `${ids}-description`;
  const hintId = `${ids}-hint`;
  const close = () => modal.ref.current?.close();
  const { phase } = props;
  const prep = prepOf(phase);
  const empty = props.subject.trim() === "";
  const canPush =
    prep !== null &&
    prep.check !== null &&
    prep.count > 0 &&
    !empty &&
    choiceProblem(
      prep,
      props.target === "branch"
        ? { kind: "branch" }
        : { kind: "new-branch", name: props.branchName },
    ) === null;
  const nameInput = useRef<HTMLInputElement | null>(null);
  const commitLink = useRef<HTMLAnchorElement | null>(null);
  const compareLink = useRef<HTMLAnchorElement | null>(null);
  // after a push focus goes to the footer's primary link (WCAG 2.4.3)
  const isDone = phase.kind === "done";
  useEffect(() => {
    if (isDone) (compareLink.current ?? commitLink.current)?.focus();
  }, [isDone]);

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
        ? (phase.problem ?? phase.prep.checkProblem)
        : null;
  const nameTaken = problem?.code === "ref-exists";
  // a name that already exists, or a refused fast-forward, goes back to the form with a new branch to name: the cursor goes to the field
  const refocus =
    phase.kind === "ready" &&
    (phase.problem?.code === "ref-exists" ||
      phase.problem?.code === "not-fast-forward")
      ? phase.problem
      : null;
  useEffect(() => {
    if (refocus !== null) nameInput.current?.focus();
  }, [refocus]);
  const alertId = `${ids}-alert`;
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
        <div className="push-repo">
          <p>
            Repository <strong>{props.repo}</strong>
          </p>
          <div className="push-repo-actions">
            {prep !== null && phase.kind !== "done" ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={props.onRefresh}
              >
                <RefreshIcon />
                Check the branch again
              </button>
            ) : null}
            {props.onAccount ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={phase.kind === "pushing"}
                onClick={(event) => props.onAccount?.(event.currentTarget)}
              >
                GitHub account…
              </button>
            ) : null}
          </div>
        </div>
        <p
          role="status"
          className={
            phase.kind === "done"
              ? "dialog-note is-success has-icon"
              : status === ""
                ? "visually-hidden"
                : undefined
          }
        >
          {phase.kind === "done" ? <CheckIcon /> : null}
          {status}
        </p>
        {phase.kind === "done" && phase.unrecorded !== null ? (
          <p className="dialog-warning">
            {`Pushed, but nf-builder couldn't record it: ${phase.unrecorded} The next push can't update the imported branch directly, so the dialog will offer a new branch.`}
          </p>
        ) : null}
        {prep !== null && phase.kind !== "done" ? (
          <>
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
              onShow={props.onShowChange}
              disabled={phase.kind === "pushing"}
              hintId={hintId}
            />
            <label className="dialog-field" htmlFor={subjectId}>
              <span>Commit message</span>
              <input
                id={subjectId}
                type="text"
                required
                value={props.subject}
                disabled={phase.kind === "pushing"}
                spellCheck
                onChange={(event) => props.onSubject(event.target.value)}
              />
            </label>
            <label className="dialog-field" htmlFor={descriptionId}>
              <span>Extended description</span>
              <textarea
                id={descriptionId}
                rows={4}
                value={props.description}
                disabled={phase.kind === "pushing"}
                spellCheck
                onChange={(event) => props.onDescription(event.target.value)}
              />
            </label>
            {prep.check !== null ? (
              <PushTo
                prep={prep}
                target={props.target}
                branchName={props.branchName}
                disabled={phase.kind === "pushing"}
                nameTaken={nameTaken}
                takenId={alertId}
                inputRef={nameInput}
                onTarget={props.onTarget}
                onBranchName={props.onBranchName}
              />
            ) : null}
          </>
        ) : null}
        {problem !== null ? (
          <div className="dialog-error" role="alert" id={alertId}>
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
          <>
            <button
              className="btn btn-secondary dialog-footer-start"
              type="button"
              onClick={close}
            >
              Close
            </button>
            <a
              ref={commitLink}
              className={
                phase.result.compareUrl !== null
                  ? "btn btn-secondary"
                  : "btn btn-primary"
              }
              href={phase.result.commitUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              View commit
            </a>
            {phase.result.compareUrl !== null ? (
              <a
                ref={compareLink}
                className="btn btn-primary"
                href={phase.result.compareUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Start a pull request
              </a>
            ) : null}
          </>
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
