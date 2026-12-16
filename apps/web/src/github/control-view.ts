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

function accountView(input: ControlInput): ControlView {
  const name = accountName(input.mode, input.login);
  const unlinked = input.projectId !== null && input.source === null;
  return {
    state: unlinked ? "not-linked" : "account",
    // the visible text sits inside the accessible name (WCAG 2.5.3)
    label: unlinked ? "Not linked" : (input.login ?? "GitHub"),
    ariaLabel: unlinked
      ? `${name}: not linked. This project isn't linked to a GitHub repository.`
      : name,
    action: "account",
    tone: "neutral",
  };
}

export function controlView(input: ControlInput): ControlView {
  const { source } = input;
  if (input.projectId === null || source === null) return accountView(input);
  const open = "Open Commit and push.";
  const make = (
    state: ControlState,
    label: string,
    tone: ControlView["tone"],
    detail: string,
  ): ControlView => ({
    state,
    label,
    ariaLabel: `GitHub: ${source.repo}, ${detail}. ${open}`,
    action: "push",
    tone,
  });
  const changes = input.changes;
  if (input.mode === "none")
    return make("signed-out", "Signed out", "warning", "signed out");
  if (changes === null || changes.kind === "not-linked")
    return make("unknown", "GitHub", "neutral", "checking changes");
  if (changes.kind === "no-baseline")
    return make("no-baseline", "Check changes", "neutral", "check changes");
  const remote = input.remote;
  if (
    remote !== null &&
    remote.projectId === input.projectId &&
    remote.sourceSha === source.sha &&
    remote.head !== source.sha
  )
    return make(
      "moved",
      "Branch moved",
      "warning",
      `the branch moved, ${plural(changes.count)}`,
    );
  if (changes.count > 0)
    return make(
      "changes",
      plural(changes.count),
      "accent",
      plural(changes.count),
    );
  return make("up-to-date", "Up to date", "neutral", "up to date");
}
