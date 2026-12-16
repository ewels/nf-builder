// Drives the Commit and push dialog (F-409): reads the sync, account and project stores, prepares the push when the dialog opens and
// whenever the account changes, and runs it. The dialog itself is a lazy chunk, so the main bundle gets only this host (QA-01).
import type { PushStep } from "@nf-builder/sources/github";
import {
  type JSX,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { LoadBoundary } from "../code/load-boundary";
import { getEngine } from "../engine/engine-client";
import { focusTarget } from "../project/focus-target";
import { useProjects } from "../project/project-store";
import { githubAccount, useGithubAccount } from "./account-store";
import {
  createdCommitSubject,
  joinCommitMessage,
  splitCommitMessage,
} from "./commit-message";
import { githubControlButton } from "./github-control";
import { openChanges } from "./open-changes";
import {
  canFastForward,
  defaultTarget,
  freeBranchName,
  importedBranch,
  type PushFlowDeps,
  preparePush,
  runPush,
} from "./push-flow";
import { pushProblem, refusedFastForward } from "./push-messages";
import { type PushPhase, prepOf } from "./push-phase";
import { githubSync, useGithubSync } from "./sync-store";

const PushDialog = lazy(() =>
  import("./push-dialog").then((m) => ({ default: m.PushDialog })),
);

const deps = (): PushFlowDeps => ({
  workspace: getEngine,
  client: () => githubAccount().getState().client(),
  now: () => new Date(),
  studio: () => githubAccount().getState().mode === "studio",
  noteRemote: (id, sha, head) =>
    githubSync().getState().noteRemote(id, sha, head),
});

export function PushDialogHost(): JSX.Element | null {
  const open = useGithubSync((s) => s.push.open);
  const opener = useGithubSync((s) => s.push.opener);
  const returnFocus = useGithubSync((s) => s.push.returnFocus);
  const handOff = useGithubSync((s) => s.push.handOff);
  const closePush = useGithubSync((s) => s.closePush);
  const current = useProjects((s) => s.status.current);
  const mode = useGithubAccount((s) => s.mode);
  const epoch = useGithubAccount((s) => s.epoch);
  const [phase, setPhase] = useState<PushPhase>({ kind: "loading" });
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState<"branch" | "new-branch">("branch");
  const [branchName, setBranchName] = useState("");
  const nameEdited = useRef(false);
  const targetKept = useRef(false);
  const edited = useRef(false);
  const alive = useRef(true);
  const projectId = current?.id ?? null;
  // a project created with a new repository starts on the direct option, with its own subject, until its first push (F-413)
  const createdHere = useGithubSync(
    (s) => projectId !== null && s.createdWithRepo.has(projectId),
  );
  const fresh =
    createdHere &&
    !(current?.source?.kind === "github" && current.source.pushed === true);
  const startFresh = useRef<{ active: boolean; name: string }>({
    active: false,
    name: "",
  });
  startFresh.current = { active: fresh, name: current?.name ?? "" };
  const repo = current?.source?.kind === "github" ? current.source.repo : "";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // prepare when the dialog opens, when the account changes, and on Refresh
  // biome-ignore lint/correctness/useExhaustiveDependencies: `epoch` and `attempt` are the triggers
  useEffect(() => {
    if (!open || projectId === null) return;
    const abort = new AbortController();
    setPhase({ kind: "loading" });
    preparePush(deps(), projectId, abort.signal).then(
      (prep) => {
        if (abort.signal.aborted) return;
        const created = startFresh.current;
        if (!edited.current) {
          if (created.active) {
            setSubject(createdCommitSubject(created.name));
            setDescription("");
            edited.current = true;
          } else {
            const split = splitCommitMessage(prep.message);
            setSubject(split.subject);
            setDescription(split.description);
          }
        }
        // the first check picks the default; later ones keep the user's choice unless it became impossible
        const kept = targetKept.current;
        setTarget((chosen) =>
          !kept
            ? created.active && canFastForward(prep)
              ? "branch"
              : defaultTarget(prep)
            : chosen === "branch" && !canFastForward(prep)
              ? "new-branch"
              : chosen,
        );
        targetKept.current = true;
        if (!nameEdited.current) setBranchName(prep.preview);
        setPhase({ kind: "ready", prep });
        // a legacy project's baseline was just built: the header and the unsaved-changes guard now have its count (ADR 0118)
        void githubSync().getState().refresh();
      },
      (error) => {
        if (abort.signal.aborted) return;
        setPhase({
          kind: "failed",
          prep: null,
          problem: {
            ...pushProblem(error, {
              repo,
              touchesWorkflows: false,
              studio: githubAccount().getState().mode === "studio",
            }),
            title: "Couldn't check the changes",
            retry: true,
          },
        });
      },
    );
    return () => abort.abort();
  }, [open, projectId, epoch, attempt, repo]);

  const forget = () => {
    edited.current = false;
    nameEdited.current = false;
    targetKept.current = false;
  };
  // a closed dialog forgets the message the user edited, unless it closed to show a change: the draft waits for the dialog to open again
  // biome-ignore lint/correctness/useExhaustiveDependencies: `forget` only writes refs
  useEffect(() => {
    if (!open && !handOff) forget();
  }, [open, handOff]);
  // another project has its own draft
  // biome-ignore lint/correctness/useExhaustiveDependencies: `projectId` is the trigger
  useEffect(forget, [projectId]);

  // focus goes back to what opened the dialog (WCAG 2.4.3)
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open && shown && returnFocus)
      focusTarget(opener, githubControlButton.current)?.focus();
    setShown(open);
  }, [open, opener, shown, returnFocus]);

  const push = useCallback(async () => {
    const prep = prepOf(phase);
    if (prep === null) return;
    const total = prep.count;
    setPhase({ kind: "pushing", step: "blobs", done: 0, total });
    const choice =
      target === "branch"
        ? ({ kind: "branch" } as const)
        : ({ kind: "new-branch", name: branchName.trim() } as const);
    const outcome = await runPush(
      deps(),
      prep,
      joinCommitMessage(subject, description),
      choice,
      {
        onProgress: (step: PushStep, done: number, of: number) => {
          if (alive.current)
            setPhase({ kind: "pushing", step, done, total: of });
        },
      },
    );
    if (!alive.current) return;
    if (outcome.kind === "failed" && outcome.problem.code === "ref-exists") {
      // keep the name and the choice; the field takes focus
      setPhase({ kind: "ready", prep, problem: outcome.problem });
    } else if (
      outcome.kind === "failed" &&
      outcome.problem.code === "not-fast-forward"
    ) {
      // GitHub refused the fast-forward: look again to tell a moved head from a protected branch, then offer a new branch with a fresh
      // free name
      try {
        const fresh = await preparePush(deps(), prep.projectId);
        if (!alive.current) return;
        const target = fresh.check?.target;
        const moved =
          target === undefined
            ? null
            : target.kind === "branch"
              ? false
              : target.reason === "moved"
                ? true
                : null;
        nameEdited.current = false;
        setBranchName(fresh.preview);
        setTarget("new-branch");
        setPhase({
          kind: "ready",
          prep: fresh,
          problem: refusedFastForward(
            importedBranch(fresh) ?? importedBranch(prep),
            moved,
          ),
        });
      } catch {
        if (!alive.current) return;
        const preview = await freeBranchName(deps(), prep.source).catch(
          () => prep.preview,
        );
        if (!alive.current) return;
        setBranchName(preview);
        setTarget("new-branch");
        setPhase({
          kind: "ready",
          prep,
          problem: refusedFastForward(importedBranch(prep), null),
        });
      }
    } else if (outcome.kind === "failed")
      setPhase({ kind: "failed", problem: outcome.problem, prep });
    else
      setPhase({
        kind: "done",
        result: outcome.result,
        unrecorded:
          outcome.kind === "pushed-unrecorded" ? outcome.reason : null,
      });
  }, [phase, subject, description, target, branchName]);

  if (!open || projectId === null) return null;
  return (
    <LoadBoundary message={null} onFail={closePush}>
      <Suspense fallback={null}>
        <PushDialog
          repo={repo}
          phase={phase}
          signedIn={mode !== "none"}
          subject={subject}
          description={description}
          onSubject={(text) => {
            edited.current = true;
            setSubject(text);
          }}
          onDescription={(text) => {
            edited.current = true;
            setDescription(text);
          }}
          target={target}
          branchName={branchName}
          onTarget={setTarget}
          onBranchName={(name) => {
            nameEdited.current = true;
            setBranchName(name);
            // a new name is no longer the taken one
            setPhase((p) =>
              p.kind === "ready" && p.problem?.code === "ref-exists"
                ? { kind: "ready", prep: p.prep }
                : p,
            );
          }}
          onPush={() => void push()}
          onRefresh={() => setAttempt((n) => n + 1)}
          onSignIn={(from) => githubAccount().getState().openDialog(from)}
          onAccount={() => {
            // the account dialog replaces this one, and closing it returns focus to the header control
            const from = opener;
            closePush();
            githubAccount().getState().openDialog(from);
          }}
          onClose={closePush}
          onShowChange={(path) => {
            // the dialog closes to show the change in the Changes tab, which takes focus; the draft stays (WCAG 2.4.3, ADR 0120 point 2)
            closePush({ returnFocus: false, handOff: true });
            void openChanges(path);
          }}
        />
      </Suspense>
    </LoadBoundary>
  );
}
