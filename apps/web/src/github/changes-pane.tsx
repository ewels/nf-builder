// The Changes tab (F-411, UX-63, ADR 0117 point 14): reads the sync, project and account stores and shows `ChangesView`. A lazy chunk,
// so the main bundle gets neither it nor Monaco's diff (QA-01).
import { type JSX, useEffect, useMemo } from "react";
import { useProjects } from "../project/project-store";
import { useGithubAccount } from "./account-store";
import { pickChange } from "./changes-tab";
import { type ChangesState, ChangesView } from "./changes-view";
import { diffSourcesFor } from "./diff-sources";
import { PushDiffLoader } from "./push-diff";
import { githubSync, useGithubSync } from "./sync-store";
import "./changes.css";

/** The `focus` count already acted on, kept across the tab's mounts so switching back to the tab doesn't take focus again. */
let handledFocus = 0;

export default function ChangesPane(): JSX.Element {
  const current = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const selection = useGithubSync((s) => s.changes);
  const project = useProjects((s) => s.status.current);
  // the account changing (a sign-in) lets a failed baseline read try again
  const epoch = useGithubAccount((s) => s.epoch);
  const projectId = project?.id ?? null;
  const repo = project?.source?.kind === "github" ? project.source.repo : "";
  const mine = currentId === projectId ? current : null;
  const ok = mine?.kind === "ok" ? mine : null;
  const entry = pickChange(ok?.changes ?? null, selection.path);
  const baselineShas = ok?.baselineShas;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `epoch` rebuilds the sources after a sign-in
  const sources = useMemo(
    () => diffSourcesFor(repo, baselineShas ?? {}),
    [repo, baselineShas, epoch],
  );
  const pendingFocus = selection.focus > 0 && selection.focus !== handledFocus;
  useEffect(() => {
    handledFocus = selection.focus;
  }, [selection.focus]);

  const state: ChangesState =
    ok !== null
      ? { kind: "ok", changes: ok.changes, count: ok.count }
      : mine !== null && mine.kind === "no-baseline"
        ? { kind: "no-baseline" }
        : { kind: "loading" };
  return (
    <ChangesView
      repo={repo}
      state={state}
      selected={entry}
      focus={pendingFocus ? selection.focus : 0}
      onSelect={(path) => githubSync().getState().selectChange(path)}
      onCommit={(opener) => githubSync().getState().openPush(opener)}
      renderDiff={(e) => (
        <PushDiffLoader
          key={`${e.path}@${baselineShas?.[e.path] ?? ""}`}
          path={e.path}
          change={e.change}
          sources={sources}
        />
      )}
    />
  );
}
