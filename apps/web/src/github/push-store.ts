// The GitHub page's checks and pushes (F-722, IO-17, IO-18, UX-63): one session per project, in memory only, so a draft and a
// running push outlive the page. No session holds a token: a thrown error's words are never kept, only what the client
// has already made safe, GitHub's sanitised reason and why a push couldn't be recorded (QA-33).
import type { PushStep } from "@nf-builder/sources/github";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { getEngine } from "../engine/engine-client";
import { projectStore } from "../project/project-store";
import { currentPage } from "../shell/page-store";
import { type ToastInput, toast } from "../ui/toast-store";
import type { ProjectMeta } from "../workspace/types";
import { githubAccount } from "./account-store";
import { joinCommitMessage } from "./commit-message";
import {
  freeBranchName,
  importedBranch,
  type PushFlowDeps,
  type PushOutcome,
  type PushPreparation,
  preparePush,
  runPush,
} from "./push-flow";
import {
  type PushProblem,
  pushProblem,
  refusedFastForward,
} from "./push-messages";
import {
  canPush,
  choiceOf,
  createdName,
  liveChanges,
  NEW_SESSION,
  NO_DRAFT,
  type PushDraft,
  type PushPhase,
  type PushSession,
  pushForm,
} from "./push-session";
import { type GithubSyncStore, githubSync } from "./sync-store";

export interface PushStoreDeps {
  flow(): PushFlowDeps;
  sync(): GithubSyncStore;
  project(id: string): ProjectMeta | null;
  isOpen(id: string): boolean;
  epoch(): number;
  /** Whether the GitHub page is showing this project. */
  shown(id: string): boolean;
  notify(input: ToastInput): void;
}

export interface PushActions {
  /** The page opened, or the account changed. */
  enter(projectId: string): Promise<void>;
  /** Check the branch again, and Retry of a failed check. */
  prepare(projectId: string): Promise<void>;
  push(projectId: string): Promise<void>;
  edit(projectId: string, change: Partial<PushDraft>): void;
  closeResult(projectId: string): void;
}

type PushState = {
  readonly sessions: Readonly<Record<string, PushSession>>;
} & PushActions;

export type PushStore = StoreApi<PushState>;

export function createPushStore(deps: PushStoreDeps): PushStore {
  const checks = new Map<string, AbortController>();
  return createStore<PushState>((set, get) => {
    const session = (id: string): PushSession =>
      get().sessions[id] ?? NEW_SESSION;
    const update = (id: string, change: Partial<PushSession>): void => {
      const prep = change.phase?.prep;
      const good = prep?.check != null ? { lastGood: prep } : {};
      set((s) => ({
        sessions: {
          ...s.sessions,
          [id]: { ...session(id), ...good, ...change },
        },
      }));
    };
    const refreshOpen = async (id: string): Promise<void> => {
      if (deps.isOpen(id)) await deps.sync().getState().refresh();
    };

    async function check(id: string, keepLast: boolean): Promise<void> {
      const before = session(id);
      if (before.phase.kind === "pushing") return;
      checks.get(id)?.abort();
      const abort = new AbortController();
      checks.set(id, abort);
      const epoch = deps.epoch();
      // what another account could read isn't shown to this one; `prep` too, as `update` keeps a checked one as `lastGood`
      const changed = before.epoch !== epoch;
      update(id, {
        phase: { kind: "loading", prep: changed ? null : before.phase.prep },
        ...(changed ? { lastGood: undefined } : {}),
        epoch,
        last: keepLast ? before.last : null,
      });
      try {
        const prep = await preparePush(deps.flow(), id, abort.signal);
        if (abort.signal.aborted) return;
        // a legacy project's baseline may have just been built: the rail and the leave warning need its count (ADR 0118)
        await refreshOpen(id);
        if (abort.signal.aborted) return;
        update(id, { phase: { kind: "ready", prep } });
      } catch (error) {
        if (abort.signal.aborted) return;
        const source = deps.project(id)?.source;
        update(id, {
          phase: {
            kind: "failed",
            prep: null,
            problem: {
              ...pushProblem(error, {
                repo: source?.kind === "github" ? source.repo : "",
                touchesWorkflows: false,
                studio: deps.flow().studio?.() ?? false,
              }),
              title: "Couldn't check the changes",
              retry: true,
            },
          },
        });
      }
    }

    /** GitHub refused the fast-forward: look again to tell a moved head from a protected branch, then offer a new branch. */
    async function refused(
      id: string,
      prep: PushPreparation,
    ): Promise<PushProblem> {
      let next: PushPreparation = prep;
      let moved: boolean | null = null;
      try {
        next = await preparePush(deps.flow(), id);
        const target = next.check?.target;
        if (target?.kind === "branch") moved = false;
        else if (target?.reason === "moved") moved = true;
      } catch {
        const preview = await freeBranchName(deps.flow(), prep.source).catch(
          () => prep.preview,
        );
        // the old check is proved stale here too
        next = { ...prep, check: null, preview };
      }
      const problem = refusedFastForward(
        importedBranch(next) ?? importedBranch(prep),
        moved,
      );
      update(id, {
        draft: {
          ...session(id).draft,
          target: "new-branch",
          branchName: null,
        },
        phase: { kind: "ready", prep: next, problem },
        // the refusal proved the earlier check stale: its direct option mustn't come back
        lastGood: next.check === null ? undefined : next,
      });
      return problem;
    }

    /** The account changed during a push that failed: look at the branch with the new one, keeping why it failed. */
    async function checkAgain(id: string): Promise<void> {
      const before = session(id).phase;
      const problem =
        before.kind === "failed" || before.kind === "ready"
          ? before.problem
          : undefined;
      const name = session(id).draft.branchName;
      await check(id, false);
      const { phase, draft } = session(id);
      if (phase.kind !== "ready" || problem === undefined) return;
      // a new name is no longer the taken one
      if (problem.code === "ref-exists" && draft.branchName !== name) return;
      update(id, {
        phase: { kind: before.kind as "failed", prep: phase.prep, problem },
      });
    }

    const tell = (
      id: string,
      text: string,
      tone: "success" | "error",
    ): void => {
      if (!deps.shown(id)) deps.notify({ key: `push:${id}`, tone, text });
    };

    return {
      sessions: {},

      async enter(id) {
        const { phase, epoch } = session(id);
        // a push that failed while the page was away is still there to read
        const held =
          (phase.kind === "failed" && phase.prep !== null) ||
          (phase.kind === "ready" && phase.problem !== undefined);
        if (held && epoch === deps.epoch()) {
          // no check now: the rail hears again what this one found, as a check ending elsewhere wasn't noted
          const { prep } = phase;
          if (prep?.check != null)
            deps.flow().noteRemote?.(id, prep.source.sha, prep.check.head);
          return;
        }
        await check(id, true);
      },

      prepare: (id) => check(id, false),

      async push(id) {
        const { phase, draft } = session(id);
        if (!deps.isOpen(id) || phase.kind === "pushing") return;
        const prep = phase.prep;
        if (prep === null) return;
        const sync = deps.sync().getState();
        const { changes, count } = liveChanges(sync, id, prep);
        const form = pushForm(draft, {
          changes,
          prep,
          createdName: createdName(sync.createdWithRepo, deps.project(id)),
        });
        if (!canPush(phase, form, count)) return;
        // taken now: the project may be deleted before the push ends
        const name = deps.project(id)?.name ?? "the project";
        const epoch = deps.epoch();
        // set before the first await, so a push is never started twice
        const pushing = (
          step: PushStep,
          done: number,
          total: number,
        ): PushPhase => ({ kind: "pushing", prep, step, done, total });
        update(id, {
          phase: pushing("blobs", 0, count),
          last: null,
          epoch,
        });
        let outcome: PushOutcome;
        try {
          outcome = await runPush(
            deps.flow(),
            prep,
            joinCommitMessage(form.subject, form.description),
            choiceOf(form),
            {
              onProgress: (step, done, total) =>
                update(id, { phase: pushing(step, done, total) }),
            },
          );
        } catch {
          // only reading the plan can throw: nothing has been sent
          outcome = {
            kind: "failed",
            problem: {
              title: "The push didn't start",
              message: "The project couldn't be read. Nothing was pushed.",
              retry: true,
              signIn: false,
            },
          };
        }
        if (outcome.kind === "failed") {
          let { problem } = outcome;
          if (problem.code === "not-fast-forward")
            problem = await refused(id, prep);
          else
            update(id, {
              phase:
                problem.code === "ref-exists"
                  ? { kind: "ready", prep, problem }
                  : { kind: "failed", prep, problem },
            });
          tell(id, `Couldn't push ${name}: ${problem.title}.`, "error");
          if (deps.epoch() !== epoch) await checkAgain(id);
          return;
        }
        const { result } = outcome;
        const unrecorded =
          outcome.kind === "pushed-unrecorded" ? outcome.reason : null;
        await refreshOpen(id);
        update(id, {
          last: { result, unrecorded },
          draft: NO_DRAFT,
          // the check from before the push is stale
          phase: { kind: "loading", prep: null },
          lastGood: undefined,
        });
        if (unrecorded === null)
          tell(id, `Pushed ${name} to ${result.branch}.`, "success");
        else
          tell(
            id,
            `Pushed ${name}, but nf-builder couldn't record it: ${unrecorded}`,
            "error",
          );
        await check(id, true);
      },

      edit(id, change) {
        const { draft, phase } = session(id);
        update(id, {
          draft: { ...draft, ...change },
          // a new name is no longer the taken one
          ...(change.branchName !== undefined &&
          phase.kind === "ready" &&
          phase.problem?.code === "ref-exists"
            ? { phase: { kind: "ready", prep: phase.prep } }
            : {}),
        });
      },

      closeResult(id) {
        update(id, { last: null });
      },
    };
  });
}

const openProject = () => projectStore().getState().status.current;

let store: PushStore | undefined;

export function pushStore(): PushStore {
  store ??= createPushStore({
    flow: () => ({
      workspace: getEngine,
      client: () => githubAccount().getState().client(),
      now: () => new Date(),
      studio: () => githubAccount().getState().mode === "studio",
      noteRemote: (id, sha, head) =>
        githubSync().getState().noteRemote(id, sha, head),
    }),
    sync: githubSync,
    project: (id) =>
      projectStore()
        .getState()
        .status.projects.find((p) => p.id === id) ??
      (openProject()?.id === id ? openProject() : null),
    isOpen: (id) => openProject()?.id === id,
    epoch: () => githubAccount().getState().epoch,
    shown: (id) => currentPage() === "github" && openProject()?.id === id,
    notify: (input) => void toast(input),
  });
  return store;
}

export function usePushSession(projectId: string | null): PushSession {
  return useStore(pushStore(), (s) =>
    projectId === null ? NEW_SESSION : (s.sessions[projectId] ?? NEW_SESSION),
  );
}

/** True while a push runs for any project. */
export function usePushing(): boolean {
  return useStore(pushStore(), (s) =>
    Object.values(s.sessions).some((x) => x.phase.kind === "pushing"),
  );
}
