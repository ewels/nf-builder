// What the header's GitHub control says and does (F-410, UX-63, ADR 0117 point 6): pure, so the states are tested without React (AR-31).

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
  readonly tone: "neutral" | "accent" | "warning";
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

/** What each control says it opens, at the end of its accessible name (WCAG 2.5.3, ADR 0117 point 14). */
export const OPENS_ACCOUNT = "Opens the GitHub account dialog.";
export const OPENS_PUSH = "Opens Commit and push.";

function accountView(input: ControlInput): ControlView {
  const name = accountName(input.mode, input.login);
  const base = { action: "account", tone: "neutral" } as const;
  if (input.projectId !== null && input.source === null)
    return {
      ...base,
      state: "not-linked",
      label: "Not synced",
      ariaLabel: `Not synced: this project isn't linked to a GitHub repository. ${name}. ${OPENS_ACCOUNT}`,
    };
  // the visible text sits inside the accessible name (WCAG 2.5.3)
  if (input.login !== null)
    return {
      ...base,
      state: "account",
      label: input.login,
      ariaLabel: `${name}. ${OPENS_ACCOUNT}`,
    };
  const label =
    input.mode === "studio" ? "Connected via Studio" : "Connect GitHub";
  return {
    ...base,
    state: "account",
    label,
    ariaLabel: `${label}: ${name}. ${OPENS_ACCOUNT}`,
  };
}

export function controlView(input: ControlInput): ControlView {
  const { source } = input;
  if (input.projectId === null || source === null) return accountView(input);
  const make = (
    state: ControlState,
    label: string,
    tone: ControlView["tone"],
  ): ControlView => ({
    state,
    label,
    ariaLabel: `${label}: GitHub repository ${source.repo}. ${OPENS_PUSH}`,
    action: "push",
    tone,
  });
  const changes = input.changes;
  if (input.mode === "none")
    return make("signed-out", "Sync · signed out", "warning");
  if (changes === null || changes.kind === "not-linked")
    return {
      state: "unknown",
      label: "Sync",
      ariaLabel: `Sync: GitHub repository ${source.repo}, checking changes. ${OPENS_PUSH}`,
      action: "push",
      tone: "neutral",
    };
  if (changes.kind === "no-baseline")
    return make("no-baseline", "Sync · check changes", "neutral");
  const remote = input.remote;
  if (
    remote !== null &&
    remote.projectId === input.projectId &&
    remote.sourceSha === source.sha &&
    remote.head !== source.sha
  )
    return make("moved", "Sync · branch moved", "warning");
  if (changes.count > 0)
    return make("changes", `Sync · ${plural(changes.count)}`, "accent");
  return make("up-to-date", "Sync · up to date", "neutral");
}
