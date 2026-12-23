// The welcome header's GitHub control (F-402, UX-63, ADR 0120 point 2, ADR 0122): the GitHub mark and "Connect GitHub",
// "Connected via Studio" or the login, opening the account dialog.
import type { JSX } from "react";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { useGithubAccount } from "./account-store";
import {
  accountView,
  type RailGithubView,
  railGithubView,
} from "./control-view";
import { useGithubSync } from "./sync-store";

export function GithubAccountButton(props: {
  readonly view: ReturnType<typeof accountView>;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="btn btn-ghost"
      aria-label={props.view.ariaLabel}
      onClick={(event) => props.onOpen(event.currentTarget)}
    >
      <ActionIcon name="github" />
      <span>{props.view.label}</span>
    </button>
  );
}

/** The welcome header's account control; a linked project's state is the rail's GitHub item (F-719). */
export function GithubControlHost(): JSX.Element {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  return (
    <GithubAccountButton view={accountView(mode, login)} onOpen={openDialog} />
  );
}

/** The open project's GitHub state, as the rail's item and the page's badge show it (F-719, F-722). */
export function useRailGithub(): RailGithubView {
  const current = useProjects((s) => s.status.current);
  const mode = useGithubAccount((s) => s.mode);
  const changes = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const remote = useGithubSync((s) => s.remote);
  const projectId = current?.id ?? null;
  return railGithubView({
    projectId,
    source: current?.source?.kind === "github" ? current.source : null,
    mode,
    changes: currentId === projectId ? changes : null,
    remote,
  });
}
