// The GitHub page of a project without a repository (F-725, UX-63, ADR 0137): a form that creates one and links the project
// to it. The attempt is `link-store`'s, so it goes on when the page is left.
import { repoNameFor } from "@nf-builder/sources/github";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { useProjects } from "../project/project-store";
import { ignoreRepeat } from "../ui/focus-rules";
import { githubAccount, useGithubAccount } from "./account-store";
import { resolveOwner } from "./create-repo-flow";
import { linkStore, useLinkSession } from "./link-store";
import { RepoFields, type RepoForm } from "./repo-fields";
import "./github.css";

const NO_STORAGE =
  "This browser can't store projects, so this one can't be linked.";

export default function NotLinked(): JSX.Element {
  const project = useProjects((s) => s.status.current);
  const ready = useProjects((s) => s.status.storage === "ready");
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const epoch = useGithubAccount((s) => s.epoch);
  const openDialog = useGithubAccount((s) => s.openDialog);
  const projectId = project?.id ?? null;
  const session = useLinkSession(projectId);
  const { phase, typed, created } = session;
  const formRef = useRef<HTMLFormElement>(null);
  const reasonId = useId();

  // in a Studio the login is unknown: GET /user fills Owner
  const [resolved, setResolved] = useState<string | null>(null);
  useEffect(() => {
    if (mode !== "studio") return;
    const abort = new AbortController();
    void resolveOwner(
      {
        client: () => githubAccount().getState().client(),
        login: () => null,
      },
      abort.signal,
    ).then((owner) => {
      if (owner !== null && !abort.signal.aborted) setResolved(owner);
    });
    return () => abort.abort();
  }, [mode]);

  // once GitHub has created the repository its owner, name and visibility are fixed
  const form: RepoForm =
    created !== null
      ? {
          enabled: true,
          owner: created.owner,
          name: created.name,
          private: created.private,
        }
      : {
          enabled: true,
          owner: typed.owner ?? login ?? resolved ?? "",
          name: typed.name ?? repoNameFor(project?.name ?? ""),
          private: typed.private,
        };
  const busy = phase.kind !== "idle";
  const signedOut = mode === "none";
  const problem = session.epoch === epoch ? session.problem : null;

  const signInButton = (
    <button
      // keyed apart from the submit button, so signing in replaces it and the focus goes on to the title
      key="sign-in"
      type="button"
      className="btn btn-primary btn-lg"
      onClick={(event) => openDialog(event.currentTarget)}
    >
      Sign in to GitHub…
    </button>
  );
  const heading = (
    <>
      <h3>Put this project on GitHub</h3>
      <p>
        Creates a repository and links this project to it, so you can push
        changes from here.
      </p>
    </>
  );
  if (signedOut && !busy && created === null)
    return (
      <div className="page-missing">
        {heading}
        <p>Sign in to GitHub to create a repository.</p>
        <div className="page-missing-action">{signInButton}</div>
      </div>
    );

  let status = "";
  let primary = "Create repository";
  if (phase.kind === "creating") {
    status = `Creating ${phase.slug} on GitHub…`;
    primary = "Creating…";
  } else if (phase.kind !== "idle") {
    status =
      phase.kind === "reading"
        ? `Reading ${phase.slug} from GitHub…`
        : `Linking this project to ${phase.slug}…`;
    primary = "Linking…";
  } else if (created !== null) {
    status = `Created ${created.fullName} on GitHub. This project isn't linked to it yet.`;
    primary = "Link this project";
  }

  return (
    <div className="page-missing">
      {heading}
      <form
        ref={formRef}
        className="github-create"
        aria-label="Create a GitHub repository"
        noValidate
        onKeyDown={ignoreRepeat}
        onSubmit={(event) => {
          event.preventDefault();
          if (projectId === null || busy || signedOut || !ready) return;
          void linkStore().getState().submit(projectId, form);
        }}
      >
        <div className="card page-card">
          <RepoFields
            variant="page"
            form={form}
            problem={problem}
            signIn={problem?.signIn === true}
            locked={busy || created !== null}
            busy={busy}
            onChange={(next) => {
              if (projectId !== null)
                linkStore().getState().edit(projectId, next, form);
            }}
            onSignIn={openDialog}
          />
        </div>
        {/* always there, so its text is announced */}
        <p
          role="status"
          className={status === "" ? "visually-hidden" : undefined}
        >
          {status}
        </p>
        {ready ? null : <p id={reasonId}>{NO_STORAGE}</p>}
        <div className="page-missing-action">
          {signedOut && !busy ? (
            signInButton
          ) : (
            <button
              key="submit"
              type="submit"
              className="btn btn-primary btn-lg"
              // off but focusable, so the focus isn't lost
              aria-disabled={busy || !ready || undefined}
              aria-describedby={ready ? undefined : reasonId}
            >
              {primary}
            </button>
          )}
          {created !== null && !busy ? (
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={() => {
                if (projectId !== null)
                  linkStore().getState().forget(projectId);
                // the user's own click: on to what they can change now
                formRef.current
                  ?.querySelectorAll<HTMLInputElement>('input[type="text"]')[1]
                  ?.focus();
              }}
            >
              Use another repository
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary btn-lg"
            onClick={(event) => openDialog(event.currentTarget)}
          >
            GitHub account…
          </button>
        </div>
        <p className="page-hint">Nothing is pushed until you commit.</p>
      </form>
    </div>
  );
}
