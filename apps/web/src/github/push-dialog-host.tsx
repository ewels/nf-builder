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
import type { PushPhase } from "./push-dialog";
import {
  type PushFlowDeps,
  type PushPreparation,
  preparePush,
  runPush,
} from "./push-flow";
import { pushProblem } from "./push-messages";
import { githubSync, useGithubSync } from "./sync-store";

const PushDialog = lazy(() =>
  import("./push-dialog").then((m) => ({ default: m.PushDialog })),
);

const prepOf = (p: PushPhase): PushPreparation | null =>
  p.kind === "ready" || p.kind === "failed" ? p.prep : null;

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
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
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
        if (!edited.current) setMessage(prep.message);
        setPhase({ kind: "ready", prep });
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
    if (!open) edited.current = false;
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
    const outcome = await runPush(deps(), prep, message, {
      onProgress: (step: PushStep, done: number, of: number) => {
        if (alive.current) setPhase({ kind: "pushing", step, done, total: of });
      },
    });
    if (!alive.current) return;
    if (outcome.kind === "failed")
      setPhase({ kind: "failed", problem: outcome.problem, prep });
    else
      setPhase({
        kind: "done",
        result: outcome.result,
        unrecorded:
          outcome.kind === "pushed-unrecorded" ? outcome.reason : null,
      });
  }, [phase, message]);

  if (!open || projectId === null) return null;
  return (
    <LoadBoundary message={null} onFail={closePush}>
      <Suspense fallback={null}>
        <PushDialog
          repo={repo}
          phase={phase}
          signedIn={mode !== "none"}
          message={message}
          onMessage={(text) => {
            edited.current = true;
            setMessage(text);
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
        />
      </Suspense>
    </LoadBoundary>
  );
}
