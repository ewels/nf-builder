// The header's GitHub control (F-402, UX-63): "GitHub" when signed out, the login when signed in; it opens the account dialog.
// F-410 will replace the content with the project's state.
import { type JSX, useRef } from "react";
import { type GithubMode, useGithubAccount } from "./account-store";

export function GithubAccountButton(props: {
  readonly mode: GithubMode;
  readonly login: string | null;
  onOpen(opener: HTMLElement): void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const text = props.login ?? "GitHub";
  // the accessible name contains the visible text (WCAG 2.5.3)
  const label =
    props.login === null
      ? props.mode === "studio"
        ? "GitHub account (using this Studio's token)"
        : "GitHub account (signed out)"
      : `GitHub account (signed in as ${props.login})`;
  return (
    <button
      ref={ref}
      type="button"
      className="btn btn-ghost github-control"
      aria-label={label}
      onClick={() => {
        if (ref.current) props.onOpen(ref.current);
      }}
    >
      {text}
    </button>
  );
}

export function GithubControlHost(): JSX.Element {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  return (
    <GithubAccountButton
      mode={mode}
      login={login}
      onOpen={(opener) => openDialog(opener)}
    />
  );
}
