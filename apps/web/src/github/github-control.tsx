// The welcome header's GitHub control (F-402, UX-63, ADR 0120 point 2, ADR 0122): the GitHub mark and "Connect GitHub",
// "Connected via Studio" or the login, opening the account dialog.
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

/** The rail's GitHub button, so the push dialog has somewhere to return focus when nothing opened it (F-413). */
export const githubControlButton = createRef<HTMLButtonElement>();

/** The welcome header's account control; a linked project's state is the rail's GitHub item (F-719). */
export function GithubControlHost(): JSX.Element | null {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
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
  return view.action === "account" ? (
    <GithubAccountButton view={view} onOpen={(opener) => openDialog(opener)} />
  ) : null;
}
