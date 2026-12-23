// The GitHub page (F-722, UX-63, ADR 0131): the page bar, and the changes and commit block or how a project gets onto GitHub.
import { type JSX, lazy } from "react";
import { githubBadge } from "../github/control-view";
import { useRailGithub } from "../github/github-control";
import { pushStore, usePushSession } from "../github/push-store";
import { repoPageUrl } from "../github/repo-page-url";
import { useProjects } from "../project/project-store";
import { GlyphIcon, RefreshIcon } from "./icons";
import { LazyBody, PageFrame, useKeepPageFocus } from "./page-frame";

const GithubBody = lazy(() => import("../github/github-body"));
const NotLinked = lazy(() => import("../github/not-linked"));

export function GithubPage(): JSX.Element {
  const current = useProjects((s) => s.status.current);
  const projectId = current?.id ?? null;
  const source = current?.source?.kind === "github" ? current.source : null;
  const pushing = usePushSession(projectId).phase.kind === "pushing";
  const badge = githubBadge(useRailGithub());
  // linking a project changes the page in place
  useKeepPageFocus(source === null ? "not-linked" : "linked");
  if (current === null || source === null)
    return (
      <PageFrame title="GitHub" badge={badge}>
        {/* a boundary of its own: a shared one would keep this, hidden and focused, while the linked body loads */}
        <LazyBody key="not-linked">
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
            onClick={() => void pushStore().getState().prepare(current.id)}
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
        <GithubBody project={current} repo={source.repo} />
      </LazyBody>
    </PageFrame>
  );
}
