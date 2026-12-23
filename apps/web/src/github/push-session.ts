// What the GitHub page holds for one project (F-722, UX-63): the check or push it is in, the last result and the edited
// fields. Pure, so the defaults are tested without React (AR-31). It never holds a token (QA-33).
import type { ChangeList } from "@nf-builder/sources";
import type { PushResult, PushStep } from "@nf-builder/sources/github";
import type { ProjectChanges, ProjectMeta } from "../workspace/types";
import {
  createdCommitSubject,
  defaultCommitMessage,
  splitCommitMessage,
} from "./commit-message";
import {
  canFastForward,
  choiceProblem,
  defaultTarget,
  type PushChoice,
  type PushPreparation,
} from "./push-flow";
import type { PushProblem } from "./push-messages";

export type PushTarget = "branch" | "new-branch";

export type PushPhase =
  | { readonly kind: "loading"; readonly prep: PushPreparation | null }
  | {
      readonly kind: "ready";
      readonly prep: PushPreparation;
      /** Why the last push didn't happen, when the user is choosing another branch (F-409). */
      readonly problem?: PushProblem;
    }
  | {
      readonly kind: "pushing";
      readonly prep: PushPreparation;
      readonly step: PushStep;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly kind: "failed";
      readonly prep: PushPreparation | null;
      readonly problem: PushProblem;
    };

export interface PushDone {
  readonly result: PushResult;
  /** Why the push couldn't be recorded locally, when it couldn't. */
  readonly unrecorded: string | null;
}

/** The fields the user edited; null means not edited. */
export interface PushDraft {
  readonly subject: string | null;
  readonly description: string | null;
  readonly target: PushTarget | null;
  readonly branchName: string | null;
}

export interface PushSession {
  readonly phase: PushPhase;
  /** The last check that answered: its branch options stay up while a later one can't (UX-63). */
  readonly lastGood?: PushPreparation;
  readonly last: PushDone | null;
  readonly draft: PushDraft;
  /** The account's epoch when the phase began. */
  readonly epoch: number | null;
}

export const NO_DRAFT: PushDraft = {
  subject: null,
  description: null,
  target: null,
  branchName: null,
};

export const NEW_SESSION: PushSession = {
  phase: { kind: "loading", prep: null },
  last: null,
  draft: NO_DRAFT,
  epoch: null,
};

/** The fields as shown and pushed. */
export interface PushForm {
  readonly subject: string;
  readonly description: string;
  readonly target: PushTarget;
  readonly branchName: string;
}

export function pushForm(
  draft: PushDraft,
  input: {
    readonly changes: ChangeList | null;
    readonly prep: PushPreparation | null;
    readonly createdName: string | null;
  },
): PushForm {
  const { prep, createdName: created } = input;
  const changes = input.changes ?? prep?.changes ?? null;
  const message =
    created !== null
      ? { subject: createdCommitSubject(created), description: "" }
      : splitCommitMessage(
          changes === null ? "" : defaultCommitMessage(changes),
        );
  const fastForward = prep !== null && canFastForward(prep);
  const target: PushTarget =
    prep !== null && !fastForward
      ? "new-branch"
      : (draft.target ??
        (created !== null && fastForward
          ? "branch"
          : prep === null
            ? "new-branch"
            : defaultTarget(prep)));
  return {
    subject: draft.subject ?? message.subject,
    description: draft.description ?? message.description,
    target,
    branchName: draft.branchName ?? prep?.preview ?? "",
  };
}

/** The name of a project created with a new repository, until its first push (F-413, ADR 0125 point 4). */
export function createdName(
  created: ReadonlySet<string>,
  project: ProjectMeta | null,
): string | null {
  if (project === null || !created.has(project.id)) return null;
  const source = project.source;
  return source?.kind === "github" && source.pushed === true
    ? null
    : project.name;
}

/**
 * The changes and their number as they are now: the sync store's read for this project, else what the branch was checked with.
 * With nothing left the checked list still stands in, so a running push keeps its message.
 */
export function liveChanges(
  sync: {
    readonly current: ProjectChanges | null;
    readonly currentId: string | null;
  },
  projectId: string,
  prep: PushPreparation | null,
): { readonly changes: ChangeList | null; readonly count: number } {
  const live =
    sync.currentId === projectId && sync.current?.kind === "ok"
      ? sync.current
      : null;
  const count = live?.count ?? prep?.count ?? 0;
  return {
    changes:
      live !== null && count > 0 ? live.changes : (prep?.changes ?? null),
    count,
  };
}

export const choiceOf = (form: PushForm): PushChoice =>
  form.target === "branch"
    ? { kind: "branch" }
    : { kind: "new-branch", name: form.branchName.trim() };

export function canPush(
  phase: PushPhase,
  form: PushForm,
  count: number,
): boolean {
  if (phase.kind !== "ready" && phase.kind !== "failed") return false;
  const prep = phase.prep;
  if (prep === null || prep.check === null) return false;
  return (
    count > 0 &&
    form.subject.trim() !== "" &&
    choiceProblem(
      prep,
      form.target === "branch"
        ? { kind: "branch" }
        : { kind: "new-branch", name: form.branchName },
    ) === null
  );
}

/** The problem to show: the failure, else why the last push didn't happen, else why the branch couldn't be checked. */
export function phaseProblem(phase: PushPhase): PushProblem | null {
  if (phase.kind === "failed") return phase.problem;
  if (phase.kind === "ready")
    return phase.problem ?? phase.prep.checkProblem ?? null;
  return null;
}
