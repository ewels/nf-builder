// The Import and Restore backup routes of the New project dialog (F-403, F-401, F-406; IO-04, IO-10, IO-12, UX-61): a
// source (Zip file or GitHub) and its inputs; the summary is the Review step (`import-review.tsx`, F-319). Presentational;
// the state is in `zip-import.ts` and `use-github-import.ts` (AR-31).
import { type JSX, useRef } from "react";
import type { GithubMode } from "../github/account-store";
import { ImportErrorNote } from "../import/import-error-actions";
import type { GithubImportView } from "../import/use-github-import";
import { FormRow } from "../ui/form-row";
import { Segmented } from "../ui/segmented";
import type { ZipImportView } from "./zip-import";

export type ImportSource = "zip" | "github";

/** What the Restore backup route says about a zip that isn't a backup. */
export const NOT_A_BACKUP =
  "This zip isn't an nf-builder backup. Use Import for a project zip.";

/** Passes the chosen file on and empties the input, so choosing the same file again still fires `change`. */
export function takeChosenFile(
  view: Pick<ZipImportView, "choose">,
  input: { files: FileList | null; value: string },
): void {
  const file = input.files?.[0] ?? null;
  input.value = "";
  view.choose(file);
}

/** The zip picker with its status line and refusal, for Import ("Zip file to import") and Restore backup ("Backup file"). */
function ZipPicker(props: {
  readonly view: ZipImportView;
  readonly busy: boolean;
  readonly label: string;
  /** The status line once the zip is read, ahead of its name; null says nothing. */
  readonly ready: string | null;
}): JSX.Element {
  const { state } = props.view;
  return (
    <>
      <FormRow stacked label={props.label}>
        {(c) => (
          <input
            id={c.id}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            disabled={props.busy}
            onChange={(event) => takeChosenFile(props.view, event.target)}
          />
        )}
      </FormRow>
      {/* one live region that stays in the page, so its changes are announced */}
      <p className="muted" role="status">
        {state.status === "reading" ? `Reading ${state.name}…` : null}
        {state.status === "ready"
          ? state.updating
            ? "Updating…"
            : props.ready === null
              ? null
              : `${props.ready} ${state.name}.`
          : null}
      </p>
      {state.status === "refused" ? (
        <p className="dialog-error" role="alert">
          {state.message}
        </p>
      ) : null}
    </>
  );
}

export function ImportSection(props: {
  readonly view: ZipImportView;
  readonly github: GithubImportView;
  readonly source: ImportSource;
  readonly busy: boolean;
  /** The GitHub account the import uses (F-402, ADR 0117): there is no token field here, only this line. */
  readonly account: {
    readonly mode: GithubMode;
    readonly login: string | null;
  };
  onSource(source: ImportSource): void;
  /** Opens the GitHub account dialog; `opener` gets focus back when it closes. */
  onSignIn(opener: HTMLElement): void;
}): JSX.Element {
  const gh = props.github;
  const refInput = useRef<HTMLInputElement>(null);
  const repoInput = useRef<HTMLInputElement>(null);
  const repository = (
    <>
      <FormRow stacked label="Repository">
        {(c) => (
          <input
            id={c.id}
            ref={repoInput}
            type="text"
            value={gh.repo}
            placeholder="owner/name or URL"
            disabled={props.busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => gh.setRepo(event.target.value)}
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
            value={gh.ref}
            placeholder="Default branch"
            disabled={props.busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => gh.setRef(event.target.value)}
          />
        )}
      </FormRow>
      <div className="import-account">
        <p className="muted">
          {props.account.mode === "studio"
            ? "Using this Studio's GitHub token."
            : props.account.mode === "token" && props.account.login !== null
              ? `Signed in to GitHub as ${props.account.login}.`
              : "Public repositories only. Sign in to import a private one."}
        </p>
        {props.account.mode === "none" ? (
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
      <p className="muted" role="status">
        {gh.state.status === "checking" ? `Checking ${gh.state.slug}…` : null}
      </p>
      {gh.state.status === "failed" ? (
        <ImportErrorNote
          view={gh.state}
          repo={gh.state.repo}
          onRetry={() => void gh.review()}
          onChangeRepo={() => {
            repoInput.current?.focus();
            repoInput.current?.select();
          }}
          onChangeRef={() => refInput.current?.focus()}
          onSignIn={props.onSignIn}
        />
      ) : null}
    </>
  );
  return (
    <>
      <div className="form-section">
        <Segmented<ImportSource>
          aria-label="Import from"
          options={[
            { value: "github", label: "GitHub" },
            { value: "zip", label: "Zip file" },
          ]}
          value={props.source}
          onChange={props.onSource}
        />
      </div>
      {props.source === "zip" ? (
        <ZipPicker
          view={props.view}
          busy={props.busy}
          label="Zip file to import"
          ready="Ready to review"
        />
      ) : (
        repository
      )}
    </>
  );
}

/** The Restore backup route: a backup zip picker, and a refusal for a zip that isn't a backup. */
export function RestoreSection(props: {
  readonly view: ZipImportView;
  readonly busy: boolean;
}): JSX.Element {
  const { state } = props.view;
  return (
    <>
      <ZipPicker
        view={props.view}
        busy={props.busy}
        label="Backup file"
        ready={
          state.status === "ready" && state.backup === null
            ? null
            : "Ready to restore"
        }
      />
      {state.status === "ready" && state.backup === null ? (
        <p className="dialog-error" role="alert">
          {NOT_A_BACKUP}
        </p>
      ) : null}
    </>
  );
}
