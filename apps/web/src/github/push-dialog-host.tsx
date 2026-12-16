// Drives the Commit and push dialog (F-409): reads the sync, account and project stores, prepares the push when the dialog opens and
// whenever the account changes, and runs it. The dialog itself is a lazy chunk, so the main bundle gets only this host (QA-01).
import { type PushStep, parseRepoInput } from "@nf-builder/sources/github";
import {
  type JSX,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LoadBoundary } from "../code/load-boundary";
import { getEngine } from "../engine/engine-client";
import { focusTarget } from "../project/focus-target";
import { useProjects } from "../project/project-store";
import { githubAccount, useGithubAccount } from "./account-store";
import { createBaselineTexts } from "./baseline-text";
import { joinCommitMessage, splitCommitMessage } from "./commit-message";
import { type DiffSources, PushDiffLoader } from "./push-diff";
import {
  canFastForward,
  defaultTarget,
  freeBranchName,
  importedBranch,
  type PushFlowDeps,
  type PushPreparation,
  preparePush,
  runPush,
} from "./push-flow";
import { pushProblem, refusedFastForward } from "./push-messages";
import { type PushPhase, prepOf } from "./push-phase";
import { githubSync, useGithubSync } from "./sync-store";

const PushDialog = lazy(() =>
  import("./push-dialog").then((m) => ({ default: m.PushDialog })),
);

// baseline texts live for the session (F-411)
const baselineTexts = createBaselineTexts(() =>
  githubAccount().getState().client(),
);

const diffSources = (prep: PushPreparation): DiffSources => {
  const parsed = parseRepoInput(prep.source.repo, "");
  return {
    async baseline(path, signal) {
      if ("error" in parsed)
        throw new Error("The repository name isn't valid.");
      const sha = prep.baselineShas[path] ?? null;
      if (sha === null) return null;
      const got = await baselineTexts.text(parsed.repo, sha, signal);
      return "text" in got ? got.text : "binary";
    },
    async current(path) {
      const text = await getEngine().readFile(path);
      if (text !== null) return text;
      return (await getEngine().readBytes(path)) === null ? null : "binary";
    },
  };
};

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
        if (!edited.current) {
          const split = splitCommitMessage(prep.message);
          setSubject(split.subject);
          setDescription(split.description);
        }
        // the first check picks the default; later ones keep the user's choice unless it became impossible
        const kept = targetKept.current;
        setTarget((chosen) =>
          !kept
            ? defaultTarget(prep)
            : chosen === "branch" && !canFastForward(prep)
              ? "new-branch"
              : chosen,
        );
        targetKept.current = true;
        if (!nameEdited.current) setBranchName(prep.preview);
        setPhase({ kind: "ready", prep });
        // a legacy project's baseline was just built: the header and the unsaved-changes guard now have its count (ADR 0117)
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

  // a closed dialog forgets the message the user edited
  useEffect(() => {
    if (!open) {
      edited.current = false;
      nameEdited.current = false;
      targetKept.current = false;
    }
  }, [open]);

  // focus goes back to what opened the dialog (WCAG 2.4.3)
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open && shown) focusTarget(opener, null)?.focus();
    setShown(open);
  }, [open, opener, shown]);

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

  const phasePrep = prepOf(phase);
  const sources = useMemo(
    () => (phasePrep === null ? null : diffSources(phasePrep)),
    [phasePrep],
  );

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
          renderDiff={
            sources === null
              ? undefined
              : (entry) => (
                  <PushDiffLoader
                    key={entry.path}
                    path={entry.path}
                    change={entry.change}
                    sources={sources}
                  />
                )
          }
        />
      </Suspense>
    </LoadBoundary>
  );
}
