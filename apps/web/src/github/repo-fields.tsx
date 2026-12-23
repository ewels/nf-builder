// The fields of a repository to create (F-413, F-725): the alert, Owner, Repository name and Private, shared by the New
// project dialog and the GitHub page. Presentational; native labelled controls only (QA-10).
import type { JSX } from "react";
import { FormRow } from "../ui/form-row";
import type { RepoFieldProblem } from "./create-repo-messages";

export interface RepoForm {
  readonly enabled: boolean;
  readonly owner: string;
  readonly name: string;
  readonly private: boolean;
}

export interface RepoFieldsProps {
  readonly form: RepoForm;
  /** A refusal or a validation message, shown on its field, or as an alert when it names none. */
  readonly problem: RepoFieldProblem | null;
  /** The problem is a refused token: offer Sign in to GitHub… beside it. */
  readonly signIn: boolean;
  readonly locked: boolean;
  readonly busy: boolean;
  /** `page`: the longer Owner help, and Private in a "Visibility" row. */
  readonly variant: "dialog" | "page";
  onChange(next: RepoForm): void;
  onSignIn(opener: HTMLElement): void;
}

export function RepoFields(props: RepoFieldsProps): JSX.Element {
  const { form, problem, locked } = props;
  const page = props.variant === "page";
  const visibility = (
    <label className="create-repo-private">
      <input
        type="checkbox"
        checked={form.private}
        // on the page it keeps the focus it may have when the attempt starts
        disabled={!page && locked}
        aria-disabled={(page && locked) || undefined}
        onChange={(event) => {
          if (!locked)
            props.onChange({ ...form, private: event.target.checked });
        }}
      />
      Private
    </label>
  );
  return (
    <>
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
        help={
          page
            ? "Your account, or an organisation you can create repositories in."
            : "Your account or an organisation"
        }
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
      {page ? (
        <div className="form-row">
          <span className="label">Visibility</span>
          {visibility}
        </div>
      ) : (
        visibility
      )}
    </>
  );
}
