// The GitHub account dialog (F-402, IO-15, UX-63, ADR 0117): paste a token to sign in, or see who is signed in and sign out.
// `GithubAccountDialog` is presentational; `GithubAccountDialogHost` reads the account store (AR-31). The token field's text
// is cleared on success and when the dialog closes.
import { TOKEN_PAGE_URL } from "@nf-builder/sources/github";
import { type FormEvent, type JSX, useEffect, useId, useState } from "react";
import { focusTarget } from "../project/focus-target";
import { useModal } from "../project/project-dialogs";
import { useProjects } from "../project/project-store";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { type GithubMode, useGithubAccount } from "./account-store";

export interface GithubAccountDialogProps {
  readonly mode: GithubMode;
  readonly login: string | null;
  readonly remembered: boolean;
  /** In a Studio without a GITHUB_TOKEN secret (ADR 0116 point 5). */
  readonly studioHint: boolean;
  /** False while storage isn't ready: Remember on this device is disabled with a note (ADR 0044). */
  readonly canRemember: boolean;
  readonly rememberFailed: string | null;
  /** Rejects with a message that never holds the token. */
  onSignIn(token: string, remember: boolean): Promise<void>;
  onSignOut(): Promise<void>;
  onClose(): void;
}

export function GithubAccountDialog(
  props: GithubAccountDialogProps,
): JSX.Element {
  const modal = useModal(props.onClose);
  const ids = useId();
  const titleId = `${ids}-title`;
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setChecking(true);
    setProblem(null);
    try {
      await props.onSignIn(token, remember && props.canRemember);
      setToken("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setChecking(false);
    }
  };
  const signOut = async () => {
    setProblem(null);
    try {
      await props.onSignOut();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const close = () => modal.ref.current?.close();

  const signedIn = props.mode === "token" && props.login !== null;
  const body =
    props.mode === "studio" ? (
      <p>Using this Studio's GitHub token.</p>
    ) : signedIn ? (
      <>
        <p>
          Signed in as <strong>{props.login}</strong>.
        </p>
        <p className="muted">
          {props.remembered
            ? "Remembered on this device."
            : "Held until you reload this page."}
        </p>
        {props.rememberFailed !== null ? (
          <p className="dialog-warning" role="status">
            {`Couldn't remember the token: ${props.rememberFailed}`}
          </p>
        ) : null}
      </>
    ) : (
      <>
        <label className="dialog-field">
          <span>Personal access token</span>
          <input
            type="password"
            value={token}
            autoComplete="off"
            spellCheck={false}
            data-autofocus
            disabled={checking}
            onChange={(event) => setToken(event.target.value)}
          />
        </label>
        <p className="muted">
          A fine-grained token with Contents, Workflows and Repository creation:
          Read and write. Contents and Workflows are for the repositories you
          sync; Repository creation is needed only to create new repositories
          from nf-builder.{" "}
          <a href={TOKEN_PAGE_URL} target="_blank" rel="noreferrer">
            Create a token on GitHub
          </a>
        </p>
        <div className="dialog-option">
          <label>
            <input
              type="checkbox"
              checked={remember}
              disabled={checking || !props.canRemember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            Remember on this device
          </label>
        </div>
        {props.canRemember ? null : (
          <p className="muted">
            This browser's storage isn't available, so the token can only be
            held until you reload this page.
          </p>
        )}
        {props.studioHint ? (
          <p className="muted">
            Add a GITHUB_TOKEN user secret to this Studio to use your GitHub
            account without pasting a token.
          </p>
        ) : null}
      </>
    );

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-sm"
      aria-labelledby={titleId}
      onClose={props.onClose}
    >
      <form onSubmit={submit}>
        <DialogHead titleId={titleId} title="GitHub account" />
        <div className="dialog-body">
          {body}
          {problem !== null ? (
            <p className="dialog-error" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          {props.mode === "studio" ? (
            <button className="btn btn-primary" type="button" onClick={close}>
              Close
            </button>
          ) : signedIn ? (
            <>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => void signOut()}
              >
                Sign out
              </button>
              <button className="btn btn-primary" type="button" onClick={close}>
                Close
              </button>
            </>
          ) : (
            <>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={close}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={checking}
              >
                {checking ? "Checking…" : "Sign in"}
              </button>
            </>
          )}
        </DialogFooter>
      </form>
    </dialog>
  );
}

/** Mounts the dialog while the store says it is open, and gives focus back to what opened it. */
export function GithubAccountDialogHost(): JSX.Element | null {
  const open = useGithubAccount((s) => s.dialogOpen);
  const opener = useGithubAccount((s) => s.opener);
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const remembered = useGithubAccount((s) => s.remembered);
  const studioHint = useGithubAccount((s) => s.studioHint);
  const rememberFailed = useGithubAccount((s) => s.rememberFailed);
  const signIn = useGithubAccount((s) => s.signIn);
  const signOut = useGithubAccount((s) => s.signOut);
  const closeDialog = useGithubAccount((s) => s.closeDialog);
  const canRemember = useProjects((s) => s.status.storage === "ready");
  // a dialog's own unmount can't restore focus (WCAG 2.4.3): put it back on the element that opened it
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open && shown)
      focusTarget(opener, document.getElementById("page-title"))?.focus();
    setShown(open);
  }, [open, opener, shown]);
  if (!open) return null;
  return (
    <GithubAccountDialog
      mode={mode}
      login={login}
      remembered={remembered}
      studioHint={studioHint}
      canRemember={canRemember}
      rememberFailed={rememberFailed}
      onSignIn={(token, remember) => signIn(token, remember)}
      onSignOut={signOut}
      onClose={closeDialog}
    />
  );
}
