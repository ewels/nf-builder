// The commit block of the GitHub page (F-722, F-409, IO-17, UX-63): the result, the status, the alert, the message, where the
// push goes and the account. Presentational: `GithubBody` reads the stores (AR-31).
import type { PushStep } from "@nf-builder/sources/github";
import {
  type JSX,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from "react";
import { CheckIcon } from "../shell/icons";
import {
  branchOptionProblem,
  canFastForward,
  choiceProblem,
  importedBranch,
  type PushPreparation,
} from "./push-flow";
import {
  canPush,
  type PushDone,
  type PushDraft,
  type PushForm,
  type PushPhase,
  phaseProblem,
} from "./push-session";

export type ChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "no-baseline" }
  | { readonly kind: "failed" }
  | {
      readonly kind: "ok";
      readonly count: number;
    };

export interface CommitFormProps {
  readonly list: ChangesState;
  readonly phase: PushPhase;
  /** The last check that answered, for the branch options while a later one can't. */
  readonly lastGood?: PushPreparation | null;
  readonly last: PushDone | null;
  readonly form: PushForm;
  readonly signedIn: boolean;
  /** "Signed in as <login>", "Connected via Studio" or "Not signed in". */
  readonly account: string;
  onEdit(change: Partial<PushDraft>): void;
  onPush(): void;
  /** Checks the branch again. */
  onCheck(): void;
  onRetryChanges(): void;
  onSignIn(opener: HTMLElement): void;
  onAccount(opener: HTMLElement): void;
  onCloseResult(): void;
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

const plural = (n: number, noun: string): string =>
  `${n} ${n === 1 ? noun : `${noun}s`}`;

function PushTo(props: {
  readonly prep: PushPreparation;
  readonly form: PushForm;
  readonly disabled: boolean;
  /** The name is taken: the id of the alert that says so, which marks the field. */
  readonly takenId: string | null;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  onEdit(change: Partial<PushDraft>): void;
}): JSX.Element {
  const ids = useId();
  const { prep, form } = props;
  const imported = importedBranch(prep);
  const why = branchOptionProblem(prep);
  const nameProblem =
    form.target === "new-branch"
      ? choiceProblem(prep, { kind: "new-branch", name: form.branchName })
      : null;
  const problemId = `${ids}-problem`;
  const whyId = `${ids}-why`;
  const describedBy =
    [nameProblem === null ? null : problemId, props.takenId]
      .filter((id) => id !== null)
      .join(" ") || undefined;
  return (
    <fieldset className="push-target" disabled={props.disabled}>
      <legend>Push to</legend>
      <label>
        <input
          type="radio"
          name={`${ids}-target`}
          checked={form.target === "branch"}
          disabled={!canFastForward(prep)}
          aria-describedby={why === null ? undefined : whyId}
          onChange={() => props.onEdit({ target: "branch" })}
        />{" "}
        Commit directly to{" "}
        {imported === null ? "the imported branch" : <code>{imported}</code>}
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
          checked={form.target === "new-branch"}
          onChange={() => props.onEdit({ target: "new-branch" })}
        />{" "}
        Create a new branch
      </label>
      {form.target === "new-branch" ? (
        <>
          <label className="dialog-field" htmlFor={`${ids}-name`}>
            <span>Branch name</span>
            <input
              id={`${ids}-name`}
              ref={props.inputRef}
              type="text"
              value={form.branchName}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={nameProblem !== null || props.takenId !== null}
              aria-describedby={describedBy}
              onChange={(event) =>
                props.onEdit({ branchName: event.target.value })
              }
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

/** The user is typing somewhere, the diff's editors included: nothing takes the focus from there (WCAG 3.2). */
const inField = (el: Element | null): boolean =>
  el?.matches(
    "input, textarea, select, [contenteditable=true], [role=textbox]",
  ) === true;

/** A held Enter repeats its keydown, and each would click the button again. Space clicks once, on release. */
const ignoreRepeat = (event: KeyboardEvent): void => {
  if (event.repeat && event.key === "Enter") event.preventDefault();
};

export function CommitForm(props: CommitFormProps): JSX.Element {
  const { list, phase, last, form } = props;
  const ids = useId();
  const alertId = `${ids}-alert`;
  const { prep } = phase;
  const pushing = phase.kind === "pushing";
  const count = list.kind === "ok" ? list.count : (prep?.count ?? 0);
  // a running push keeps its fields and button, though the changes are recorded before it ends
  const hasFields = count > 0 || pushing;
  const files = count > 0 ? count : (prep?.count ?? 0);
  const problem = phaseProblem(phase);
  // the options stay while a later check can't answer, so the field being typed in isn't removed
  const options = prep?.check != null ? prep : (props.lastGood ?? null);

  const nameInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const commitLink = useRef<HTMLAnchorElement>(null);
  const compareLink = useRef<HTMLAnchorElement>(null);
  // a new result takes the focus at its primary link, unless the user is elsewhere (WCAG 2.4.3)
  const seenResult = useRef(last);
  useEffect(() => {
    if (seenResult.current === last) return;
    seenResult.current = last;
    if (last === null) return;
    const active = document.activeElement;
    // the body or a focusable ancestor of the form (Safari, on a click) is nowhere
    if (
      active !== null &&
      !active.contains(formRef.current) &&
      (inField(active) ||
        formRef.current?.closest(".github-side")?.contains(active) !== true)
    )
      return;
    (compareLink.current ?? commitLink.current)?.focus();
  }, [last]);
  // Retry takes its alert away: the focus goes on to the push button, else to the title (WCAG 2.4.3)
  const pushRef = useRef<HTMLButtonElement>(null);
  // the phase a started Retry left: only its end moves the focus, never an edit
  const retried = useRef<PushPhase | null>(null);
  useEffect(() => {
    if (retried.current === null || retried.current === phase) return;
    retried.current = null;
    if (inField(document.activeElement)) return;
    const push = pushRef.current;
    (push !== null && !push.disabled
      ? push
      : document.getElementById("page-title")
    )?.focus();
  }, [phase]);
  // a failed push is retried by pushing again, which takes a token; signed out, Sign in is the recovery
  const retryPushes =
    phase.kind === "failed" && prep?.check != null && count > 0;
  // why that push can't start now; the Retry stays focusable, so the focus is never lost
  const retryWhy =
    !retryPushes || canPush(phase, form, count)
      ? null
      : form.subject.trim() === ""
        ? "Enter a commit message to retry."
        : "Fix the branch name to retry.";
  const retryWhyId = `${ids}-retry-why`;
  // a name that already exists, or a refused fast-forward, leaves a new branch to name: the cursor goes to the field
  const refocus =
    phase.kind === "ready" &&
    (phase.problem?.code === "ref-exists" ||
      phase.problem?.code === "not-fast-forward")
      ? phase.problem
      : null;
  const seenRefocus = useRef(refocus);
  useEffect(() => {
    if (seenRefocus.current === refocus) return;
    seenRefocus.current = refocus;
    const active = document.activeElement;
    if (
      refocus !== null &&
      (active === null ||
        active.contains(formRef.current) ||
        active === pushRef.current)
    )
      nameInput.current?.focus();
  }, [refocus]);

  let status: string;
  let quiet = false;
  let readFailed = false;
  if (phase.kind === "pushing")
    status = STEP_TEXT(phase.step, phase.done, phase.total);
  else if (phase.kind === "loading") status = "Checking the changes…";
  else if (list.kind === "no-baseline")
    status = "nf-builder hasn't compared this project with GitHub yet.";
  // a failed check says so in the alert
  else if (phase.kind === "failed" && phase.prep === null) status = "";
  else if (list.kind === "failed") {
    status = "The changes couldn't be read.";
    readFailed = true;
  } else if (list.kind === "loading") status = "Checking the changes…";
  else if (count === 0) status = "There are no changes to push.";
  else {
    status = plural(count, "change");
    quiet = true;
  }

  const why = !hasFields && prep !== null ? branchOptionProblem(prep) : null;
  // keyed apart from the push button, so signing in replaces it and the account dialog's focus doesn't return to it
  const signInButton = (cls: string) => (
    <button
      key="sign-in"
      type="button"
      className={cls}
      onClick={(event) => props.onSignIn(event.currentTarget)}
    >
      Sign in to GitHub…
    </button>
  );

  return (
    <form
      ref={formRef}
      className="github-commit"
      aria-label="Commit and push"
      onSubmit={(event) => event.preventDefault()}
    >
      <p
        role="status"
        className={
          last === null ? "visually-hidden" : "dialog-note is-success has-icon"
        }
      >
        {last === null ? null : (
          <>
            <CheckIcon />
            {last.result.created
              ? `Pushed to the new branch ${last.result.branch}.`
              : `Pushed to ${last.result.branch}.`}
          </>
        )}
      </p>
      {last !== null && last.unrecorded !== null ? (
        <p className="dialog-warning">
          {`Pushed, but nf-builder couldn't record it: ${last.unrecorded} The next push can't update the imported branch directly, so this page will offer a new branch.`}
        </p>
      ) : null}
      {last === null ? null : (
        <div className="push-result-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              props.onCloseResult();
              document.getElementById("page-title")?.focus();
            }}
          >
            Close
          </button>
          <a
            ref={commitLink}
            className={`btn ${last.result.compareUrl === null ? "btn-primary" : "btn-secondary"} btn-sm`}
            href={last.result.commitUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            View commit
          </a>
          {last.result.compareUrl === null ? null : (
            <a
              ref={compareLink}
              className="btn btn-primary btn-sm"
              href={last.result.compareUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Start a pull request
            </a>
          )}
        </div>
      )}
      <p
        role="status"
        className={quiet || status === "" ? "visually-hidden" : "muted"}
      >
        {status}
        {readFailed ? (
          <>
            {" "}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onKeyDown={ignoreRepeat}
              onClick={props.onRetryChanges}
            >
              Retry
            </button>
          </>
        ) : null}
      </p>
      {why === null ? null : <p className="muted">{why}</p>}
      {prep?.adopted ? (
        <p className="muted">
          {`Changes are compared with commit ${prep.source.sha.slice(0, 7)}. Files deleted before nf-builder tracked changes aren't included.`}
        </p>
      ) : null}
      {problem === null ? null : (
        <div className="dialog-error" role="alert" id={alertId}>
          <p>
            <strong>{problem.title}</strong>
          </p>
          <p>{problem.message}</p>
          <p>
            {problem.retry && (props.signedIn || !retryPushes) ? (
              <button
                type="button"
                className="btn btn-secondary"
                aria-disabled={retryWhy === null ? undefined : true}
                aria-describedby={retryWhy === null ? undefined : retryWhyId}
                onKeyDown={ignoreRepeat}
                onClick={() => {
                  if (retryWhy !== null) return;
                  retried.current = phase;
                  if (retryPushes) props.onPush();
                  else props.onCheck();
                }}
              >
                Retry
              </button>
            ) : null}{" "}
            {problem.signIn ? signInButton("btn btn-secondary") : null}
          </p>
          {retryWhy !== null && problem.retry && props.signedIn ? (
            <p id={retryWhyId}>{retryWhy}</p>
          ) : null}
        </div>
      )}
      {hasFields ? (
        <>
          <label className="dialog-field" htmlFor={`${ids}-subject`}>
            <span>Commit message</span>
            <input
              id={`${ids}-subject`}
              type="text"
              required
              value={form.subject}
              disabled={pushing}
              spellCheck
              onChange={(event) =>
                props.onEdit({ subject: event.target.value })
              }
            />
          </label>
          <label className="dialog-field" htmlFor={`${ids}-description`}>
            <span>Extended description</span>
            <textarea
              id={`${ids}-description`}
              rows={3}
              value={form.description}
              disabled={pushing}
              spellCheck
              onChange={(event) =>
                props.onEdit({ description: event.target.value })
              }
            />
          </label>
          {options !== null ? (
            <PushTo
              prep={options}
              form={form}
              disabled={pushing}
              takenId={problem?.code === "ref-exists" ? alertId : null}
              inputRef={nameInput}
              onEdit={props.onEdit}
            />
          ) : null}
        </>
      ) : null}
      {!props.signedIn ? (
        signInButton("btn btn-primary btn-lg push-submit")
      ) : hasFields ? (
        // while pushing it stays focusable, so the focus isn't lost
        <button
          key="push"
          ref={pushRef}
          type="button"
          className="btn btn-primary btn-lg push-submit"
          disabled={!pushing && !canPush(phase, form, count)}
          aria-disabled={pushing || undefined}
          onKeyDown={ignoreRepeat}
          onClick={() => {
            if (!pushing) props.onPush();
          }}
        >
          Commit and push {plural(files, "file")}
        </button>
      ) : null}
      <div className="push-account">
        <span className="muted">{props.account}</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={(event) => props.onAccount(event.currentTarget)}
        >
          GitHub account…
        </button>
      </div>
    </form>
  );
}
