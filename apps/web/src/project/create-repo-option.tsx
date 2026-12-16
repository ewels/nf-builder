// "Create a GitHub repository" in the New project dialog's Options (F-413, UX-60, ADR 0125): the checkbox, and once ticked Owner,
// Repository name and Private. Presentational: the dialog holds the state. Native labelled controls only (QA-10).
import type { CreatedRepository } from "@nf-builder/sources/github";
import { type JSX, useId } from "react";
import type { GithubMode } from "../github/account-store";
import type { RepoFieldProblem } from "../github/create-repo-messages";
import { FormRow } from "../ui/form-row";

export interface RepoForm {
  readonly enabled: boolean;
  readonly owner: string;
  readonly name: string;
  readonly private: boolean;
}

export interface CreateRepoOptionProps {
  readonly account: { readonly mode: GithubMode };
  readonly form: RepoForm;
  /** The repository GitHub has already created: the fields are read-only and say so. */
  readonly created: CreatedRepository | null;
  /** A refusal or a validation message, shown on its field. */
  readonly problem: RepoFieldProblem | null;
  /** The problem is a refused token: offer Sign in to GitHub… beside it. */
  readonly signIn: boolean;
  readonly busy: boolean;
  onChange(next: RepoForm): void;
  onSignIn(opener: HTMLElement): void;
}

export function CreateRepoOption(props: CreateRepoOptionProps): JSX.Element {
  const { form, created, problem } = props;
  const id = useId();
  const descriptionId = `${id}-description`;
  const hintId = `${id}-hint`;
  const signedOut = props.account.mode === "none";
  const locked = props.busy || created !== null;
  return (
    <div className="dialog-option">
      <label>
        <input
          type="checkbox"
          checked={form.enabled && !signedOut}
          disabled={signedOut || locked}
          onChange={(event) =>
            props.onChange({ ...form, enabled: event.target.checked })
          }
          aria-describedby={
            signedOut ? `${descriptionId} ${hintId}` : descriptionId
          }
        />
        Create a GitHub repository
      </label>
      <span className="muted" id={descriptionId}>
        Creates a repository on GitHub, links this project to it and opens
        Commit and push for the first commit.
      </span>
      {signedOut ? (
        <div className="create-repo-signin">
          <p className="muted" id={hintId}>
            Sign in to GitHub to create a repository.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={props.busy}
            onClick={(event) => props.onSignIn(event.currentTarget)}
          >
            Sign in to GitHub…
          </button>
        </div>
      ) : null}
      {/* stays in the page, empty until the repository exists, so its text is announced */}
      <p className="muted" role="status">
        {created === null ? null : `Created ${created.fullName} on GitHub.`}
      </p>
      {form.enabled && !signedOut ? (
        <div className="create-repo-fields">
          {problem?.field === null ? (
            <div className="create-repo-signin">
              <p className="dialog-error" role="alert">
                {problem.message}
              </p>
              {props.signIn ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={props.busy}
                  onClick={(event) => props.onSignIn(event.currentTarget)}
                >
                  Sign in to GitHub…
                </button>
              ) : null}
            </div>
          ) : null}
          <FormRow
            label="Owner"
            required
            help="Your account or an organisation"
            error={problem?.field === "owner" ? problem.message : null}
            announce
          >
            {(c) => (
              <input
                id={c.id}
                aria-describedby={c.describedBy}
                aria-invalid={c.invalid}
                required
                type="text"
                value={form.owner}
                placeholder="e.g. octocat"
                readOnly={locked}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) =>
                  props.onChange({ ...form, owner: event.target.value })
                }
              />
            )}
          </FormRow>
          <FormRow
            label="Repository name"
            required
            error={problem?.field === "name" ? problem.message : null}
            announce
          >
            {(c) => (
              <input
                id={c.id}
                aria-describedby={c.describedBy}
                aria-invalid={c.invalid}
                required
                type="text"
                value={form.name}
                placeholder="e.g. my-pipeline"
                readOnly={locked}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) =>
                  props.onChange({ ...form, name: event.target.value })
                }
              />
            )}
          </FormRow>
          <label className="create-repo-private">
            <input
              type="checkbox"
              checked={form.private}
              disabled={locked}
              onChange={(event) =>
                props.onChange({ ...form, private: event.target.checked })
              }
            />
            Private
          </label>
        </div>
      ) : null}
    </div>
  );
}
