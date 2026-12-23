// What the GitHub control says and does, on the welcome header and the rail's GitHub item (F-410, F-719, UX-63,
// ADR 0118 point 6, ADR 0131): pure, so the states are tested without React (AR-31).

import type { GithubSource, ProjectChanges } from "../workspace/types";
import type { GithubMode } from "./account-store";
import type { GithubSyncState } from "./sync-store";

export type ControlState =
  | "account"
  | "signed-out"
  | "no-baseline"
  | "up-to-date"
  | "changes"
  | "moved"
  | "unknown";

export interface ControlInput {
  /** The open project, or null. */
  readonly projectId: string | null;
  /** Its GitHub link, or null when it has none. */
  readonly source: GithubSource | null;
  readonly mode: GithubMode;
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

/** What the account control says it opens, at the end of its accessible name (WCAG 2.5.3, ADR 0120 point 2). */
export const OPENS_ACCOUNT = "Opens the GitHub account dialog.";

/** The welcome header's account control: the visible text starts the accessible name, or is in it (WCAG 2.5.3). */
export function accountView(
  mode: GithubMode,
  login: string | null,
): { readonly label: string; readonly ariaLabel: string } {
  const name = accountName(mode, login);
  if (login !== null)
    return { label: login, ariaLabel: `${name}. ${OPENS_ACCOUNT}` };
  const label = mode === "studio" ? "Connected via Studio" : "Connect GitHub";
  return { label, ariaLabel: `${label}: ${name}. ${OPENS_ACCOUNT}` };
}

/** What the rail's GitHub item says (F-719, UX-63): its state, in words for its name. */
export interface RailGithubView {
  readonly state: ControlState;
  /** The number of changes to push; only for state `changes`. */
  readonly count: number | null;
  readonly stateText: string;
  readonly ariaLabel: string;
}

/** The states in order of precedence. */
function githubState(input: ControlInput): ControlState {
  const { source, changes, remote } = input;
  if (input.projectId === null || source === null) return "account";
  if (input.mode === "none") return "signed-out";
  if (changes === null || changes.kind === "not-linked") return "unknown";
  if (changes.kind === "no-baseline") return "no-baseline";
  if (
    remote !== null &&
    remote.projectId === input.projectId &&
    remote.sourceSha === source.sha &&
    remote.head !== source.sha
  )
    return "moved";
  return changes.count > 0 ? "changes" : "up-to-date";
}

export function railGithubView(input: ControlInput): RailGithubView {
  const state = githubState(input);
  const count =
    state === "changes" && input.changes?.kind === "ok"
      ? input.changes.count
      : null;
  const texts: Record<ControlState, string> = {
    account: "not linked",
    "signed-out": "signed out",
    "no-baseline": "changes not checked yet",
    "up-to-date": "up to date",
    changes: `${plural(count ?? 0)} to push`,
    moved: "branch moved",
    unknown: "checking changes",
  };
  const stateText = texts[state];
  return { state, count, stateText, ariaLabel: `GitHub, ${stateText}` };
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
