// The picker of the Include and Include pipeline palette items (F-314, UX-15, QA-11, ADR 0076). A source can't be
// guessed, so this one add asks: a labelled list of what the worker found. Escape or Cancel closes it and the browser
// returns focus to the palette item that opened it. Include pipeline also has a GitHub route (F-414, IO-23, ADR 0128):
// step 1 names the repository, step 2 reviews its params and config files before anything is written.
import type {
  IncludeCandidate,
  PipelineReviewResult,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { useStore } from "zustand";
import { githubAccount, useGithubAccount } from "../github/account-store";
import { ImportErrorNote } from "../import/import-error-actions";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { FormRow } from "../ui/form-row";
import { Listbox } from "../ui/listbox";
import { Segmented } from "../ui/segmented";
import { includePickerStore } from "./include-picker-store";
import {
  type GithubPipelineView,
  offeredDeclarations,
  useGithubPipeline,
} from "./use-github-pipeline";
import { paletteAdd, pipelineIncluded } from "./use-palette-add";

const optionText = (c: IncludeCandidate): string =>
  c.kind === "pipeline" ? c.path : `${c.name} (${c.kind}) from ${c.path}`;

const keyOf = (c: IncludeCandidate): string => `${c.path}\u0000${c.name}`;

/** The dialog for the pick in the store, or nothing. */
export function IncludeDialogHost(): JSX.Element | null {
  const current = useStore(includePickerStore, (s) => s.current);
  return current === null ? null : <IncludeDialog pick={current} />;
}

type Source = "project" | "github";

const BUSY = new Set(["checking", "downloading"]);

const count = (n: number): string => `${n} ${n === 1 ? "file" : "files"}`;

/** Step 1 of the GitHub route: the repository, the ref, the account line and the status or refusal. */
export function GithubRepoStep(props: {
  readonly view: GithubPipelineView;
  readonly account: {
    readonly mode: "none" | "token" | "studio";
    readonly login: string | null;
  };
  onSignIn(opener: HTMLElement): void;
  /** Focus the Repository field when this step appears (after Back from the review). */
  readonly focusRepo?: boolean;
}): JSX.Element {
  const { view, account } = props;
  const { state } = view;
  const busy = BUSY.has(state.status);
  const repoInput = useRef<HTMLInputElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.focusRepo === true) repoInput.current?.focus();
  }, [props.focusRepo]);
  return (
    <>
      <FormRow stacked label="Repository">
        {(c) => (
          <input
            id={c.id}
            ref={repoInput}
            type="text"
            value={view.repo}
            placeholder="owner/name or URL"
            disabled={busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => view.setRepo(event.target.value)}
          />
        )}
      </FormRow>
      <FormRow stacked label="Branch, tag or commit">
        {(c) => (
          <input
            id={c.id}
            ref={refInput}
            data-field="ref"
            type="text"
            value={view.ref}
            placeholder="Default branch"
            disabled={busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => view.setRef(event.target.value)}
          />
        )}
      </FormRow>
      <div className="import-account">
        <p className="muted">
          {account.mode === "studio"
            ? "Using this Studio's GitHub token."
            : account.mode === "token" && account.login !== null
              ? `Signed in to GitHub as ${account.login}.`
              : "Public repositories only. Sign in to include a pipeline from a private one."}
        </p>
        {account.mode === "none" ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={(event) => props.onSignIn(event.currentTarget)}
          >
            Sign in to GitHub…
          </button>
        ) : null}
      </div>
      {/* one live region that stays in the page, so its changes are announced */}
      <p className="muted" role="status">
        {state.status === "checking" ? `Checking ${state.slug}…` : null}
        {state.status === "downloading"
          ? `Downloading ${state.done} of ${state.total} files…`
          : null}
      </p>
      {state.status === "failed" ? (
        <ImportErrorNote
          view={state}
          repo={state.repo}
          onRetry={() => void view.review()}
          onChangeRepo={() => {
            repoInput.current?.focus();
            repoInput.current?.select();
          }}
          onChangeRef={() => refInput.current?.focus()}
          onSignIn={props.onSignIn}
        />
      ) : null}
      {state.status === "refused" ? (
        <p className="dialog-error" role="alert">
          {state.message}
        </p>
      ) : null}
    </>
  );
}

const rowText = (
  r: NonNullable<PipelineReviewResult["reads"][number]["row"]>,
) => `${r.type}${r.value === null ? "" : ` = ${r.value}`}`;

/** Step 2: what would be written, the pipeline's params, and a checkbox per config file and per declaration. */
export function PipelineReviewStep(props: {
  readonly view: GithubPipelineView;
  /** How many files the import writes. */
  readonly count: number;
}): JSX.Element | null {
  const ids = useId();
  const { state } = props.view;
  const heading = useRef<HTMLHeadingElement>(null);
  // entering the review moves focus off the button that got here, so another Enter doesn't include at once
  const entered = state.status === "reviewing";
  useEffect(() => {
    if (entered) heading.current?.focus();
  }, [entered]);
  if (state.status !== "reviewing") return null;
  const { review, ticked, declined, progress } = state;
  const busy = progress !== null;
  const { names } = review;
  const declare = offeredDeclarations(review, ticked);
  const nested = review.reads.filter(
    (r) => r.kind === "nested" && r.configs.some((c) => ticked.has(c)),
  );
  const hint = names.param === null ? null : `--${names.param}.<name>`;
  return (
    <>
      <p>
        <code>{review.folder}</code>
        {` · called ${names.workflow} · ${count(props.count)}`}
      </p>
      <h3 ref={heading} tabIndex={-1} className="include-heading">
        Params
      </h3>
      {review.params.length === 0 ? (
        <p className="muted">This pipeline takes no params.</p>
      ) : (
        <>
          <table className="include-params">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th scope="col">Default</th>
              </tr>
            </thead>
            <tbody>
              {review.params.map((p) => (
                <tr key={p.name}>
                  <th scope="row">{p.name}</th>
                  <td>
                    <code>{p.type}</code>
                  </td>
                  <td>
                    {p.value === null ? "Required" : <code>{p.value}</code>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hint === null ? null : (
            <p className="muted">
              Set them from the command line with <code>{hint}</code>, in a
              params file under {names.param}, or in this project's config.
            </p>
          )}
        </>
      )}
      {review.configs.length === 0 ? null : (
        <fieldset className="include-group" disabled={busy}>
          <legend>Config files</legend>
          {review.configs.map((c, i) => {
            const warnId = (w: number) => `${ids}-c${i}-${w}`;
            return (
              <div key={c.path} className="include-check">
                <label>
                  <input
                    type="checkbox"
                    value={c.path}
                    checked={ticked.has(c.path)}
                    aria-describedby={
                      c.warnings.length === 0
                        ? undefined
                        : c.warnings.map((_, w) => warnId(w)).join(" ")
                    }
                    onChange={() => props.view.toggleConfig(c.path)}
                  />{" "}
                  <span>{c.path}</span>
                </label>
                {c.warnings.map((w, n) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed per review and the id is by index
                  <p key={n} id={warnId(n)} className="muted">
                    {w}
                  </p>
                ))}
              </div>
            );
          })}
        </fieldset>
      )}
      {declare.length === 0 &&
      nested.length === 0 &&
      review.declarationsNote === null ? null : (
        <fieldset className="include-group" disabled={busy}>
          <legend>Params the config files read</legend>
          {declare.map((r) => (
            <div key={r.name} className="include-check">
              <label>
                <input
                  type="checkbox"
                  value={r.name}
                  checked={!declined.has(r.name)}
                  onChange={() => props.view.toggleDeclare(r.name)}
                />{" "}
                <span>{`Declare ${r.name} in this project's params`}</span>
                {r.row === null ? null : (
                  <span className="muted">{` (${rowText(r.row)})`}</span>
                )}
              </label>
            </div>
          ))}
          {nested.map((r) => (
            <p key={r.name} className="muted">
              {`${r.configs.filter((c) => ticked.has(c)).join(", ")} reads params.${r.name} from this project, not the pipeline's default.`}
            </p>
          ))}
          {review.declarationsNote === null ? null : (
            <p className="muted">{review.declarationsNote}</p>
          )}
        </fieldset>
      )}
      <p className="muted" role="status">
        {progress === null
          ? null
          : `Downloading ${progress.done} of ${progress.total} files…`}
      </p>
    </>
  );
}

/** The GitHub route's buttons: Review on step 1; Back and Include pipeline on step 2; Cancel on both. */
export function GithubButtons(props: {
  readonly view: GithubPipelineView;
  onCancel(): void;
  /** Called after Back, once the view is on step 1. */
  onBack?(): void;
}): JSX.Element {
  const { view } = props;
  const { state } = view;
  const reviewing = state.status === "reviewing";
  const including = reviewing && state.progress !== null;
  return (
    <>
      {reviewing ? (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={including}
          onClick={() => {
            view.back();
            props.onBack?.();
          }}
        >
          Back
        </button>
      ) : null}
      <button
        type="button"
        className="btn btn-secondary"
        onClick={props.onCancel}
      >
        Cancel
      </button>
      {reviewing ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={including}
          onClick={() => void view.include()}
        >
          Include pipeline
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={BUSY.has(state.status) || view.repo.trim() === ""}
          onClick={() => void view.review()}
        >
          Review
        </button>
      )}
    </>
  );
}

export function IncludeDialog({
  pick,
}: {
  readonly pick: NonNullable<
    ReturnType<typeof includePickerStore.getState>["current"]
  >;
}): JSX.Element {
  const close = () => includePickerStore.getState().close();
  const modal = useModal(close);
  const titleId = useId();
  const listId = useId();
  const isPipeline = pick.kind === "pipeline";
  // a pipeline can come from GitHub; with nothing in this project to pick, that is where the dialog opens
  const [source, setSource] = useState<Source>(
    isPipeline && pick.candidates.length === 0 ? "github" : "project",
  );
  const [backed, setBacked] = useState(false);
  const github = useGithubPipeline(pick.at, (outcome) => {
    // closing the dialog first returns focus to the palette item, as Cancel does (UX-15, QA-11)
    modal.ref.current?.close();
    pipelineIncluded(outcome);
  });
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const [chosen, setChosen] = useState<string>(
    pick.candidates[0] === undefined ? "" : keyOf(pick.candidates[0]),
  );
  const title = isPipeline ? "Include pipeline" : "Include";
  const add = () => {
    const found = pick.candidates.find((c) => keyOf(c) === chosen);
    if (found === undefined) return;
    // closing the dialog first returns focus to the palette item, as Cancel does (UX-15, QA-11)
    modal.ref.current?.close();
    void paletteAdd(
      pick.item,
      pick.at,
      isPipeline
        ? { path: found.path }
        : { path: found.path, name: found.name },
    );
  };
  const { state } = github;
  const reviewing = source === "github" && state.status === "reviewing";
  const cancel = () => modal.ref.current?.close();
  return (
    <dialog
      ref={modal.ref}
      className={`dialog ${reviewing ? "dialog-lg" : "dialog-md"} include-dialog`}
      aria-labelledby={titleId}
      onClose={close}
    >
      <DialogHead titleId={titleId} title={title} />
      <div className="dialog-body">
        {isPipeline ? (
          <div className="form-section">
            <Segmented<Source>
              aria-label="Include from"
              options={[
                { value: "project", label: "This project" },
                { value: "github", label: "GitHub" },
              ]}
              value={source}
              onChange={setSource}
            />
          </div>
        ) : null}
        {source === "github" ? (
          reviewing ? (
            <PipelineReviewStep
              view={github}
              count={state.listed.plan.files.length}
            />
          ) : (
            <GithubRepoStep
              view={github}
              account={{ mode, login }}
              focusRepo={backed}
              onSignIn={(opener) =>
                githubAccount().getState().openDialog(opener)
              }
            />
          )
        ) : pick.candidates.length === 0 ? (
          <p className="muted">
            No pipelines in this project to include. Choose GitHub to include
            one from a repository.
          </p>
        ) : (
          <>
            <p id={listId}>
              {isPipeline
                ? "Choose the pipeline to include. It is called from this workflow."
                : "Choose what to include. A process, workflow or agent is also called from this workflow."}
            </p>
            <Listbox
              className="include-list"
              rows={Math.min(8, Math.max(3, pick.candidates.length))}
              aria-labelledby={titleId}
              aria-describedby={listId}
              value={chosen}
              options={pick.candidates.map((c) => ({
                value: keyOf(c),
                label: optionText(c),
              }))}
              onChange={setChosen}
              onActivate={add}
            />
          </>
        )}
      </div>
      <DialogFooter>
        {source === "project" ? (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={cancel}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pick.candidates.length === 0}
              onClick={add}
            >
              {title}
            </button>
          </>
        ) : (
          <GithubButtons
            view={github}
            onCancel={cancel}
            onBack={() => setBacked(true)}
          />
        )}
      </DialogFooter>
    </dialog>
  );
}
