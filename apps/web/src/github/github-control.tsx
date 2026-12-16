// The header's GitHub control (F-402, F-410, UX-63, ADR 0120 point 2, ADR 0121, ADR 0124): the GitHub mark and "Connect GitHub", "Connected via
// Studio" or the login (opening the account dialog) with no project; a project that isn't linked reads "Not linked" once an account or Studio token is
// connected and "Connect GitHub" otherwise (ADR 0122); for a linked
// project one status control (Sync · signed out, up to date, N changes, branch moved, check changes), primary only when there are changes to push and
// secondary otherwise (ADR 0124, superseding ADR 0121 point 1), enabled in every state, that opens Commit and push, which links on to the account
// dialog.
import { createRef, type JSX, useRef } from "react";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { useGithubAccount } from "./account-store";
import { type ControlView, controlView } from "./control-view";
import { useGithubSync } from "./sync-store";

export function GithubAccountButton(props: {
  readonly view: ControlView;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      className="btn btn-ghost github-control"
      data-action="account"
      aria-label={props.view.ariaLabel}
      onClick={() => {
        if (ref.current) props.onOpen(ref.current);
      }}
    >
      <ActionIcon name="github" />
      <span>{props.view.label}</span>
    </button>
  );
}

/** The Sync status button, so the push dialog has somewhere to return focus when nothing opened it (F-413). */
export const githubControlButton = createRef<HTMLButtonElement>();

/**
 * The one control for a GitHub-linked project: its state in words, opening Commit and push (F-410, UX-63). For a linked project View on GitHub takes Export .zip's
 * place (ADR 0123); this control is the header's primary button only when there are changes to push (state "changes") and a secondary button in
 * every other state, and it stays enabled in every state (ADR 0124, superseding ADR 0121 point 1).
 */
export function GithubStatusButton(props: {
  readonly view: ControlView;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  return (
    <button
      ref={githubControlButton}
      type="button"
      className={`btn ${props.view.state === "changes" ? "btn-primary" : "btn-secondary"} github-control`}
      data-state={props.view.state}
      data-action={props.view.action}
      aria-label={props.view.ariaLabel}
      onClick={() => {
        if (githubControlButton.current)
          props.onOpen(githubControlButton.current);
      }}
    >
      <ActionIcon name="sync" />
      <span>{props.view.label}</span>
    </button>
  );
}

export function GithubControlHost(): JSX.Element {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  const openPush = useGithubSync((s) => s.openPush);
  const current = useProjects((s) => s.status.current);
  const changes = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const remote = useGithubSync((s) => s.remote);
  const projectId = current?.id ?? null;
  const source = current?.source?.kind === "github" ? current.source : null;
  const view = controlView({
    projectId,
    source,
    mode,
    login,
    changes: currentId === projectId ? changes : null,
    remote,
  });
  if (view.action === "account")
    return (
      <GithubAccountButton
        view={view}
        onOpen={(opener) => openDialog(opener)}
      />
    );
  return <GithubStatusButton view={view} onOpen={openPush} />;
}
