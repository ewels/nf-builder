// The GitHub page (F-722, UX-63, ADR 0131): the page bar, and the changes and commit block or how a project gets onto GitHub.
import { type JSX, lazy } from "react";
import { useGithubAccount } from "../github/account-store";
import { githubBadge, railGithubView } from "../github/control-view";
import { pushStore, usePushSession } from "../github/push-store";
import { repoPageUrl } from "../github/repo-page-url";
import { useGithubSync } from "../github/sync-store";
import { useProjects } from "../project/project-store";
import { GlyphIcon, RefreshIcon } from "./icons";
import { LazyBody, PageFrame } from "./page-frame";

const GithubBody = lazy(() => import("../github/github-body"));
const NotLinked = lazy(() => import("../github/not-linked"));

export function GithubPage(): JSX.Element {
  const current = useProjects((s) => s.status.current);
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const changes = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const remote = useGithubSync((s) => s.remote);
  const projectId = current?.id ?? null;
  const source = current?.source?.kind === "github" ? current.source : null;
  const pushing = usePushSession(projectId).phase.kind === "pushing";
  const badge = githubBadge(
    railGithubView({
      projectId,
      source,
      mode,
      login,
      changes: currentId === projectId ? changes : null,
      remote,
    }),
  );
  if (source === null || projectId === null)
    return (
      <PageFrame title="GitHub" badge={badge}>
        <LazyBody>
          <NotLinked />
        </LazyBody>
      </PageFrame>
    );
  const url = repoPageUrl(source.repo, source.ref);
  return (
    <PageFrame
      title="GitHub"
      path={source.repo}
      badge={badge}
      layout="fill"
      actions={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pushing}
            onClick={() => void pushStore().getState().prepare(projectId)}
          >
            <RefreshIcon />
            Check the branch again
          </button>
          {url === null ? null : (
            <a
              className="btn btn-secondary"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GlyphIcon name="external" size={16} />
              View on GitHub
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          )}
        </>
      }
    >
      <LazyBody>
        <GithubBody />
      </LazyBody>
    </PageFrame>
  );
}
