// The header's GitHub control (F-402, F-410, UX-63, ADR 0117 point 14): a sync icon and "Connect GitHub", "Connected via Studio" or the
// login (opening the account dialog) with no project, "Not synced" for one that isn't linked; for a linked project one status control
// (Sync · signed out, up to date, N changes, branch moved, check changes) that opens Commit and push, which links on to the account dialog.
import { type JSX, useRef } from "react";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { type GithubMode, useGithubAccount } from "./account-store";
import { type ControlView, controlView } from "./control-view";
import { useGithubSync } from "./sync-store";

export function GithubAccountButton(props: {
  readonly mode: GithubMode;
  readonly login: string | null;
  /** The visible text when it isn't the login or "Connect GitHub" ("Not synced" for a project without a repository, F-410). */
  readonly text?: string;
  /** The accessible name when it says more than the account (a project that isn't linked, F-410). */
  readonly label?: string;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const view = controlView({
    projectId: null,
    source: null,
    mode: props.mode,
    login: props.login,
    changes: null,
    remote: null,
  });
  // the accessible name contains the visible text (WCAG 2.5.3)
  const text = props.text ?? view.label;
  const label = props.label ?? view.ariaLabel;
  return (
    <button
      ref={ref}
      type="button"
      className="btn btn-ghost github-control"
      data-action="account"
      aria-label={label}
      onClick={() => {
        if (ref.current) props.onOpen(ref.current);
      }}
    >
      <ActionIcon name="sync" />
      <span>{text}</span>
    </button>
  );
}

/**
 * The one control for a GitHub-linked project: its state in words, opening Commit and push (F-410, UX-63). With changes to push it is
 * the header's primary button, in Export .zip's place (ADR 0117 point 13).
 */
export function GithubStatusButton(props: {
  readonly view: ControlView;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      className={
        props.view.state === "changes"
          ? "btn btn-primary github-control"
          : `btn btn-ghost github-control github-control-${props.view.tone}`
      }
      data-state={props.view.state}
      data-action={props.view.action}
      aria-label={props.view.ariaLabel}
      onClick={() => {
        if (ref.current) props.onOpen(ref.current);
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
        mode={mode}
        login={login}
        text={view.label}
        label={view.ariaLabel}
        onOpen={(opener) => openDialog(opener)}
      />
    );
  return <GithubStatusButton view={view} onOpen={openPush} />;
}
