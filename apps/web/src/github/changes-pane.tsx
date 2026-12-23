// The Changes tab (F-411, UX-63, ADR 0120 point 2): reads the sync, project and account stores and shows `ChangesView`. A lazy chunk,
// so the main bundle gets neither it nor Monaco's diff (QA-01).
import { type JSX, useMemo, useRef } from "react";
import { useProjects } from "../project/project-store";
import { useGithubAccount } from "./account-store";
import type { ChangesState } from "./changes-list";
import { pickChange } from "./changes-tab";
import { ChangesView } from "./changes-view";
import { diffSourcesFor } from "./diff-sources";
import { PushDiffLoader } from "./push-diff";
import { githubSync, useGithubSync } from "./sync-store";
import "./changes.css";

export default function ChangesPane(): JSX.Element {
  const current = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const refreshFailed = useGithubSync((s) => s.refreshFailed);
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
  // the loaders read the latest SHAs through a ref, so a recount after a save doesn't restart them
  const shas = useRef(baselineShas);
  shas.current = baselineShas;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `epoch` rebuilds the sources after a sign-in
  const sources = useMemo(
    () => diffSourcesFor(repo, () => shas.current ?? {}),
    [repo, epoch],
  );

  // the tab only opens for a linked project: "not-linked" and a failed read both end in Retry
  const failed =
    mine?.kind === "not-linked" || (mine === null && refreshFailed);
  const state: ChangesState =
    ok !== null
      ? { kind: "ok", changes: ok.changes, count: ok.count }
      : mine !== null && mine.kind === "no-baseline"
        ? { kind: "no-baseline" }
        : failed
          ? { kind: "failed" }
          : { kind: "loading" };
  return (
    <ChangesView
      repo={repo}
      state={state}
      selected={entry}
      focus={selection.focusPending}
      onFocused={() => githubSync().getState().consumeFocus()}
      onRetry={() => void githubSync().getState().refresh()}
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
