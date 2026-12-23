// The GitHub page's body (F-722, UX-63, ADR 0131): the changes and the commit block beside the chosen file's diff. It reads the
// sync, project, account and push stores. A lazy chunk, so the main bundle gets neither it nor Monaco's diff (QA-01).
import { type JSX, useEffect, useMemo, useRef } from "react";
import { useProjects } from "../project/project-store";
import { useKeepPageFocus } from "../shell/page-frame";
import { EmptyState } from "../ui/state";
import { githubAccount, useGithubAccount } from "./account-store";
import { pickChange } from "./change-entries";
import { ChangesList, type ChangesState } from "./changes-list";
import { CommitForm } from "./commit-form";
import { diffSourcesFor } from "./diff-sources";
import { PushDiffLoader } from "./push-diff";
import { createdName, liveChanges, pushForm } from "./push-session";
import { pushStore, usePushSession } from "./push-store";
import { githubSync, useGithubSync } from "./sync-store";
import "./github.css";

export default function GithubBody(): JSX.Element {
  const project = useProjects((s) => s.status.current);
  const current = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const refreshFailed = useGithubSync((s) => s.refreshFailed);
  const selected = useGithubSync((s) => s.changePath);
  const created = useGithubSync((s) => s.createdWithRepo);
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const epoch = useGithubAccount((s) => s.epoch);
  const projectId = project?.id ?? null;
  const repo = project?.source?.kind === "github" ? project.source.repo : "";
  const session = usePushSession(projectId);

  // check when the page opens or the project changes, and again after a sign-in or sign-out
  // biome-ignore lint/correctness/useExhaustiveDependencies: `repo` and `epoch` are triggers
  useEffect(() => {
    if (projectId !== null) void pushStore().getState().enter(projectId);
  }, [projectId, repo, epoch]);

  const mine = currentId === projectId ? current : null;
  const ok = mine?.kind === "ok" ? mine : null;
  // the page is only here for a linked project: "not-linked" and a failed read both end in Retry
  const failed =
    mine?.kind === "not-linked" || (mine === null && refreshFailed);
  const list: ChangesState =
    ok !== null
      ? { kind: "ok", changes: ok.changes, count: ok.count }
      : mine?.kind === "no-baseline"
        ? { kind: "no-baseline" }
        : failed
          ? { kind: "failed" }
          : { kind: "loading" };
  const { prep } = session.phase;
  const live = liveChanges({ current, currentId }, projectId ?? "", prep);
  const form = pushForm(session.draft, {
    changes: live.changes,
    prep,
    createdName: createdName(created, project),
  });
  const entry = pickChange(ok?.changes ?? null, selected);
  const baselineShas = ok?.baselineShas;
  // the loaders read the latest SHAs through a ref, so a recount after a save doesn't restart them
  const shas = useRef(baselineShas);
  shas.current = baselineShas;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `epoch` rebuilds the sources after a sign-in
  const sources = useMemo(
    () => diffSourcesFor(repo, () => shas.current ?? {}),
    [repo, epoch],
  );
  // a focused row can go with its change, by an undo or a push (QA-11)
  useKeepPageFocus(`${list.kind}:${ok?.count ?? 0}`);

  const retryChanges = () => void githubSync().getState().refresh();
  const openAccount = (opener: HTMLElement) =>
    githubAccount().getState().openDialog(opener);
  const withProject = (run: (id: string) => void) => {
    if (projectId !== null) run(projectId);
  };

  return (
    <div className="github-page">
      <section className="github-side" aria-label="Changes and commit">
        {ok !== null && (ok.count > 0 || ok.changes.managed.length > 0) ? (
          <ChangesList
            changes={ok.changes}
            selected={entry}
            onSelect={(path) => githubSync().getState().selectChange(path)}
          />
        ) : null}
        <CommitForm
          // another project has its own result and problem: they aren't news to it
          key={projectId ?? ""}
          list={list}
          phase={session.phase}
          last={session.last}
          form={form}
          signedIn={mode !== "none"}
          account={
            login !== null
              ? `Signed in as ${login}`
              : mode === "studio"
                ? "Connected via Studio"
                : "Not signed in"
          }
          onEdit={(change) =>
            withProject((id) => pushStore().getState().edit(id, change))
          }
          onPush={() =>
            withProject((id) => void pushStore().getState().push(id))
          }
          onCheck={() => {
            if (list.kind === "failed") retryChanges();
            withProject((id) => void pushStore().getState().prepare(id));
          }}
          onRetryChanges={retryChanges}
          onSignIn={openAccount}
          onAccount={openAccount}
          onCloseResult={() =>
            withProject((id) => pushStore().getState().closeResult(id))
          }
        />
      </section>
      <section
        className="github-diff"
        aria-label={entry === null ? "Changes" : `Changes in ${entry.path}`}
      >
        {entry !== null ? (
          <>
            <p className="github-diff-path mono">{entry.path}</p>
            <div className="github-diff-sides">
              <span>On GitHub</span>
              <span>In this project</span>
            </div>
            <div className="github-diff-body">
              <PushDiffLoader
                key={`${entry.path}@${baselineShas?.[entry.path] ?? ""}`}
                path={entry.path}
                change={entry.change}
                sources={sources}
              />
            </div>
          </>
        ) : ok?.count === 0 ? (
          <EmptyState title="No changes to push" />
        ) : null}
      </section>
    </div>
  );
}
