// The welcome header's GitHub control (F-402, UX-63, ADR 0120 point 2, ADR 0122): the GitHub mark and "Connect GitHub",
// "Connected via Studio" or the login, opening the account dialog.
import { type JSX, useRef } from "react";
import { ActionIcon } from "../ui/action-icons";
import { useGithubAccount } from "./account-store";
import { accountView } from "./control-view";

export function GithubAccountButton(props: {
  readonly view: ReturnType<typeof accountView>;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      className="btn btn-ghost"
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

/** The welcome header's account control; a linked project's state is the rail's GitHub item (F-719). */
export function GithubControlHost(): JSX.Element {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  return (
    <GithubAccountButton
      view={accountView(mode, login)}
      onOpen={(opener) => openDialog(opener)}
    />
  );
}
