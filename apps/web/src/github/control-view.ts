// What the GitHub control says and does, on the welcome header and the rail's GitHub item (F-410, F-719, UX-63,
// ADR 0118 point 6, ADR 0131): pure, so the states are tested without React (AR-31).

import type { GithubSource, ProjectChanges } from "../workspace/types";
import type { GithubMode } from "./account-store";
import type { GithubSyncState } from "./sync-store";

export type ControlState =
  | "account"
  | "not-linked"
  | "signed-out"
  | "no-baseline"
  | "up-to-date"
  | "changes"
  | "moved"
  | "unknown";

export interface ControlView {
  readonly state: ControlState;
  readonly label: string;
  readonly ariaLabel: string;
  /** `account` opens the GitHub account dialog; `push` opens Commit and push. */
  readonly action: "account" | "push";
}

export interface ControlInput {
  /** The open project, or null. */
  readonly projectId: string | null;
  /** Its GitHub link, or null when it has none. */
  readonly source: GithubSource | null;
  readonly mode: GithubMode;
  readonly login: string | null;
  /** The open project's changes, null until read. */
  readonly changes: ProjectChanges | null;
  readonly remote: GithubSyncState["remote"];
}

const plural = (n: number): string => `${n} ${n === 1 ? "change" : "changes"}`;

/** The account's name for assistive technology: who is signed in, or how the app gets its token (F-402). */
export function accountName(mode: GithubMode, login: string | null): string {
  if (login !== null) return `GitHub account (signed in as ${login})`;
  return mode === "studio"
    ? "GitHub account (using this Studio's token)"
    : "GitHub account (signed out)";
}

/** What each control says it opens, at the end of its accessible name (WCAG 2.5.3, ADR 0120 point 2). */
export const OPENS_ACCOUNT = "Opens the GitHub account dialog.";
export const OPENS_PUSH = "Opens Commit and push.";

function accountView(input: ControlInput): ControlView {
  const name = accountName(input.mode, input.login);
  const open = input.projectId !== null && input.source === null;
  // an open project without a repository, for a signed-in user or in a Studio, reads "Not linked" (ADR 0122, which replaces ADR 0121 point 3's account label); the visible text starts the accessible name (WCAG 2.5.3)
  if (open && (input.login !== null || input.mode === "studio"))
    return {
      state: "not-linked",
      action: "account",
      label: "Not linked",
      ariaLabel: `Not linked: this project isn't linked to a GitHub repository. ${name}. ${OPENS_ACCOUNT}`,
    };
  const unlinked = open
    ? " This project isn't linked to a GitHub repository."
    : "";
  const state = open ? "not-linked" : "account";
  if (input.login !== null)
    return {
      state,
      action: "account",
      label: input.login,
      ariaLabel: `${name}.${unlinked} ${OPENS_ACCOUNT}`,
    };
  const label =
    input.mode === "studio" ? "Connected via Studio" : "Connect GitHub";
  return {
    state,
    action: "account",
    label,
    ariaLabel: `${label}: ${name}.${unlinked} ${OPENS_ACCOUNT}`,
  };
}

export function controlView(input: ControlInput): ControlView {
  const { source } = input;
  if (input.projectId === null || source === null) return accountView(input);
  const make = (state: ControlState, label: string): ControlView => ({
    state,
    label,
    ariaLabel: `${label}: GitHub repository ${source.repo}. ${OPENS_PUSH}`,
    action: "push",
  });
  const changes = input.changes;
  if (input.mode === "none") return make("signed-out", "Sync · signed out");
  if (changes === null || changes.kind === "not-linked")
    return {
      state: "unknown",
      label: "Sync",
      ariaLabel: `Sync: GitHub repository ${source.repo}, checking changes. ${OPENS_PUSH}`,
      action: "push",
    };
  if (changes.kind === "no-baseline")
    return make("no-baseline", "Sync · check changes");
  const remote = input.remote;
  if (
    remote !== null &&
    remote.projectId === input.projectId &&
    remote.sourceSha === source.sha &&
    remote.head !== source.sha
  )
    return make("moved", "Sync · branch moved");
  if (changes.count > 0)
    return make("changes", `Sync · ${plural(changes.count)}`);
  return make("up-to-date", "Sync · up to date");
}

/** What the rail's GitHub item says and does (F-719, UX-63): the same states, in words for its name. */
export interface RailGithubView {
  readonly state: ControlState;
  readonly action: "account" | "push";
  /** The number of changes to push; only for state `changes`. */
  readonly count: number | null;
  readonly stateText: string;
  readonly ariaLabel: string;
}

export function railGithubView(input: ControlInput): RailGithubView {
  const { state, action } = controlView(input);
  const count =
    state === "changes" && input.changes?.kind === "ok"
      ? input.changes.count
      : null;
  const texts: Record<ControlState, string> = {
    account: "not linked",
    "not-linked": "not linked",
    "signed-out": "signed out",
    "no-baseline": "changes not checked yet",
    "up-to-date": "up to date",
    changes: `${plural(count ?? 0)} to push`,
    moved: "branch moved",
    unknown: "checking changes",
  };
  const stateText = texts[state];
  return {
    state,
    action,
    count,
    stateText,
    ariaLabel: `GitHub, ${stateText}`,
  };
}

/** The GitHub page's badge: the rail item's state, capitalised (F-722). */
export function githubBadge(view: RailGithubView): {
  readonly tone: "neutral" | "success" | "warning";
  readonly text: string;
} {
  return {
    tone:
      view.state === "up-to-date"
        ? "success"
        : view.state === "moved"
          ? "warning"
          : "neutral",
    text: view.stateText.charAt(0).toUpperCase() + view.stateText.slice(1),
  };
}
