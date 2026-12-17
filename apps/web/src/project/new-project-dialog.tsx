// The New project dialog (F-203, UX-60): name, Nextflow version, Start blank or From a template, Publish docs, and the
// projects stored in this browser. A native <dialog> opened modally; native controls only, so it works by keyboard
// (QA-10, QA-11) and inside a cross-origin frame (ADR 0044). An error shows inline and the dialog stays open.
import { BLANK_TEMPLATE, type TemplateList } from "@nf-builder/engine";
import { type ImportSummary, importProblem } from "@nf-builder/sources";
import {
  type CreatedRepository,
  ownerProblem,
  ownsAsUser,
  repoNameFor,
  repoNameProblem,
  repoSlug,
} from "@nf-builder/sources/github";
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { GithubMode } from "../github/account-store";
import type { RepositoryChoice } from "../github/create-repo-flow";
import {
  createRepoProblem,
  type RepoFieldProblem,
} from "../github/create-repo-messages";
import { BackupSummaryView } from "../import/backup-summary";
import {
  githubImportProblem,
  githubProjectName,
} from "../import/github-import";
import { ImportErrorNote } from "../import/import-error-actions";
import { plural } from "../import/import-summary";
import { type ImportErrorView, importErrorView } from "../import/messages";
import type { GithubImportView } from "../import/use-github-import";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { FormRow } from "../ui/form-row";
import { Select } from "../ui/select";
import { ErrorState, LoadingState } from "../ui/state";
import {
  DEFAULT_PROJECT_NAME,
  normaliseProjectName,
  PROJECT_NAME_MAX,
} from "../workspace/project-name";
import type { ImportChoice } from "../workspace/types";
import { CreateRepoOption, type RepoForm } from "./create-repo-option";
import { ImportReview } from "./import-review";
import {
  ImportSection,
  type ImportSource,
  NOT_A_BACKUP,
  RestoreSection,
} from "./import-section";
import { useModal } from "./project-dialogs";
import type { GithubImportRun } from "./project-store";
import { TemplateCard } from "./template-card";
import type { TemplatesView } from "./templates";
import {
  type ZipImportState,
  type ZipImportView,
  zipProjectName,
} from "./zip-import";

export type NewProjectRoute = "blank" | "template" | "import" | "restore";

export interface NewProjectRequest {
  readonly name: string;
  readonly languageVersion: string;
  /** The pack's template id; Start blank is `BLANK_TEMPLATE`, which the worker resolves, so it needs no list. Not set for an import. */
  readonly template?: string;
  /** The staged zip and the ignore list to select its files with (F-403). */
  readonly import?: ImportChoice;
  /** What the Review step showed, for the import report once the project is open (session-only, F-319). */
  readonly importSummary?: ImportSummary;
  readonly publishDocs: boolean;
  /** Generate metro map (F-607, UX-60): assets/metro_map.mmd, `manifest.diagram` and the README embed. Always false for an import. */
  readonly metroMap: boolean;
  /** The repository to create first (F-413): the dialog creates it, then sends `github` instead. */
  readonly repository?: RepositoryChoice;
  /** The repository GitHub created for this project (F-413, ADR 0125); the store links the project to it. */
  readonly github?: CreatedRepository;
}

export interface NewProjectForm {
  readonly name: string;
  readonly languageVersion: string;
  readonly route: NewProjectRoute;
  readonly templateId: string | null;
  readonly publishDocs: boolean;
  readonly metroMap: boolean;
  readonly zip: ZipImportState;
  /** "Create a GitHub repository" (F-413); only read on Start blank and From a template. */
  readonly repo?: RepoForm;
}

/** A message, and the repository field it belongs on when it is about one (F-413). */
export interface RequestError {
  readonly error: string;
  readonly field?: "owner" | "name";
}

/** The request for a filled-in form, or the message to show when it can't be made. */
export function newProjectRequest(
  form: NewProjectForm,
  list: TemplateList | null,
): NewProjectRequest | RequestError {
  const name = normaliseProjectName(form.name);
  if (name === null)
    return { error: `Enter a name of 1 to ${PROJECT_NAME_MAX} characters.` };
  if (form.route === "restore")
    return { error: "Choose a backup file to restore." };
  if (form.route === "import") {
    const { zip } = form;
    // a refusal is already on screen in the Import section, so Create only asks for another file
    if (zip.status === "empty" || zip.status === "refused")
      return { error: "Choose a zip file to import." };
    if (zip.status === "reading")
      return { error: `Reading ${zip.name}. Try again in a moment.` };
    if (zip.updating)
      return { error: "Updating the summary. Try again in a moment." };
    const problem = importProblem(zip.summary);
    if (problem !== null) return { error: problem };
    return {
      name,
      languageVersion: form.languageVersion,
      publishDocs: false, // hidden on the Import route (UX-60)
      metroMap: false,
      import: { id: zip.id, ignore: zip.ignore },
      importSummary: zip.summary,
    };
  }
  let template: string | null = BLANK_TEMPLATE;
  if (form.route === "template") {
    if (list === null) return { error: "Templates aren't loaded yet." };
    template = form.templateId;
  }
  if (template === null) return { error: "Choose a template." };
  const { repo } = form;
  let repository: RepositoryChoice | undefined;
  if (repo?.enabled === true) {
    const owner = ownerProblem(repo.owner);
    if (owner !== null) return { error: owner, field: "owner" };
    const repoName = repoNameProblem(repo.name);
    if (repoName !== null) return { error: repoName, field: "name" };
    repository = { owner: repo.owner, name: repo.name, private: repo.private };
  }
  return {
    name,
    languageVersion: form.languageVersion,
    template,
    publishDocs: form.publishDocs,
    metroMap: form.metroMap,
    ...(repository === undefined ? {} : { repository }),
  };
}

/** What Create does: send a request, show a message, or ask for the template list again after it failed. */
export type SubmitOutcome =
  | { readonly request: NewProjectRequest }
  | RequestError
  | { readonly reload: true };

export function submitOutcome(
  form: NewProjectForm,
  templates: TemplatesView["state"],
): SubmitOutcome {
  const list = templates.status === "ready" ? templates.list : null;
  const request = newProjectRequest(form, list);
  if (!("error" in request)) return { request };
  // only a missing list is special; a bad name or no chosen template is reported as it is
  const waiting =
    form.route === "template" &&
    list === null &&
    normaliseProjectName(form.name) !== null;
  if (!waiting) return request;
  if (templates.status === "error") return { reload: true };
  return { error: "Templates are still loading. Try again in a moment." };
}

const ROUTES: readonly { route: NewProjectRoute; label: string }[] = [
  { route: "blank", label: "Start blank" },
  { route: "template", label: "From a template" },
  { route: "import", label: "Import" },
  { route: "restore", label: "Restore backup" },
];

export interface NewProjectDialogProps {
  readonly languageVersions: readonly string[];
  /** The template hook (`useTemplates`), called with the version chosen in the dialog. */
  readonly useTemplates: (version: string) => TemplatesView;
  readonly initialRoute: NewProjectRoute;
  /** The route chosen in the dialog, remembered for the next time it opens (F-319, UX-01). */
  readonly onRouteChange?: (route: NewProjectRoute) => void;
  /** The Import route's source when the dialog opens; Zip file when not given. */
  readonly initialSource?: ImportSource;
  /** The Import route's step when the dialog opens; Source when not given (F-319). */
  readonly initialStep?: "source" | "review";
  /** The zip import hook (`useZipImport`): its stage is discarded when the dialog closes. */
  readonly useZipImport: () => ZipImportView;
  /** The GitHub import hook (`useGithubImport`): its listing is dropped when the dialog closes. */
  readonly useGithubImport: () => GithubImportView;
  /** `signal` aborts when the dialog closes: a project not yet stored must then not be (F-413). */
  onCreate(request: NewProjectRequest, signal: AbortSignal): Promise<void>;
  /** Restores the staged backup as new projects (F-406). */
  onRestore(id: string): Promise<void>;
  /** Downloads, stores and opens a reviewed repository (F-401). Rejects with a `GithubError` or an `Error`. */
  onImportGithub(
    run: GithubImportRun,
    o: { signal: AbortSignal; onProgress(done: number, total: number): void },
  ): Promise<void>;
  /** The GitHub account the import uses; none when not given (F-402). */
  readonly account?: {
    readonly mode: GithubMode;
    readonly login: string | null;
  };
  /** Opens the GitHub account dialog on top of this one (F-402); `opener` gets focus back when it closes. */
  onSignIn?(opener: HTMLElement): void;
  /** Creates the repository on GitHub (F-413, ADR 0125); the option "Create a GitHub repository" is offered only when this is given. Rejects with a `GithubError`. */
  onCreateRepository?(
    choice: RepositoryChoice,
    signal: AbortSignal,
  ): Promise<CreatedRepository>;
  /** The signed-in account's login when the dialog doesn't know it (a Studio); null when it can't be read. */
  onResolveOwner?(signal: AbortSignal): Promise<string | null>;
  onClose(): void;
}

const NO_ACCOUNT = { mode: "none", login: null } as const;

export function NewProjectDialog(props: NewProjectDialogProps): JSX.Element {
  const modal = useModal(props.onClose);
  const signIn = (opener: HTMLElement) => props.onSignIn?.(opener);
  const ids = useId();
  const titleId = `${ids}-title`;
  const [name, setName] = useState(DEFAULT_PROJECT_NAME);
  const [languageVersion, setLanguageVersion] = useState(
    props.languageVersions[0] ?? "",
  );
  const { state: templates, reload } = props.useTemplates(languageVersion);
  const [chosenRoute, setChosenRoute] = useState<NewProjectRoute>(
    props.initialRoute,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [publishDocs, setPublishDocs] = useState(true);
  const [metroMap, setMetroMap] = useState(true);
  const list = templates.status === "ready" ? templates.list : null;
  const templateId = chosen ?? list?.templates[0]?.id ?? null;
  const zipView = props.useZipImport();
  const zip = zipView.state;
  // the zip's name becomes the project name while the field still holds the default or the last name taken from a zip
  const [autoName, setAutoName] = useState(DEFAULT_PROJECT_NAME);
  const zipName = zip.status === "ready" ? zip.name : null;
  useEffect(() => {
    if (zipName === null) return;
    const next = zipProjectName(zipName);
    setName((current) => (current === autoName ? next : current));
    setAutoName(next);
  }, [zipName, autoName]);
  const github = props.useGithubImport();
  const [source, setSource] = useState<ImportSource>(
    props.initialSource ?? "zip",
  );
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  // closing the dialog (Escape, Cancel, a route change) aborts a download, or a repository being created, still running (plan 2.2)
  useEffect(() => () => abort.current?.abort(), []);
  const account = props.account ?? NO_ACCOUNT;
  // "Create a GitHub repository" (F-413): what the user typed; Owner and name follow the account and the project name until edited
  const [repo, setRepo] = useState({ enabled: false, private: true });
  const [typedOwner, setTypedOwner] = useState<string | null>(null);
  const [typedName, setTypedName] = useState<string | null>(null);
  const [resolvedOwner, setResolvedOwner] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedRepository | null>(null);
  const [repoProblem, setRepoProblem] = useState<
    (RepoFieldProblem & { readonly signIn: boolean }) | null
  >(null);
  const [repoStep, setRepoStep] = useState<{
    readonly step: "creating" | "reading";
    readonly slug: string;
  } | null>(null);
  const resolving = useRef<AbortController | null>(null);
  useEffect(() => () => resolving.current?.abort(), []);
  // once GitHub has created the repository its owner, name and visibility are fixed
  const repoForm: RepoForm =
    created === null
      ? {
          ...repo,
          owner: typedOwner ?? account.login ?? resolvedOwner ?? "",
          name: typedName ?? repoNameFor(name),
        }
      : {
          enabled: repo.enabled,
          owner: created.owner,
          name: created.name,
          private: created.private,
        };
  const changeRepo = (next: RepoForm) => {
    setRepoProblem(null);
    setRepo({ enabled: next.enabled, private: next.private });
    if (next.owner !== repoForm.owner) setTypedOwner(next.owner);
    if (next.name !== repoForm.name) setTypedName(next.name);
    // in a Studio the login is unknown: GET /user fills Owner when the option is first ticked (decision 5)
    if (
      next.enabled &&
      !repo.enabled &&
      repoForm.owner === "" &&
      typedOwner === null &&
      props.onResolveOwner !== undefined
    ) {
      resolving.current?.abort();
      const controller = new AbortController();
      resolving.current = controller;
      void props.onResolveOwner(controller.signal).then((login) => {
        if (login !== null && !controller.signal.aborted)
          setResolvedOwner(login);
      });
    }
  };
  // the repository's name becomes the project name while the field still holds the default or the last name taken from a repository
  const [autoRepoName, setAutoRepoName] = useState(DEFAULT_PROJECT_NAME);
  const repoName = githubProjectName(github.repo);
  useEffect(() => {
    if (repoName === null) return;
    setName((current) => (current === autoRepoName ? repoName : current));
    setAutoRepoName(repoName);
  }, [repoName, autoRepoName]);
  // a backup chosen on the Import route moves the dialog to Restore backup (F-406, IO-04)
  const route: NewProjectRoute =
    chosenRoute === "import" &&
    source === "zip" &&
    zip.status === "ready" &&
    zip.backup !== null
      ? "restore"
      : chosenRoute;
  const githubSelected = route === "import" && source === "github";
  // a staged backup is restored, not created: the dialog drops the name, version and ignore list (F-406, UX-60)
  const backup =
    route === "restore" && zip.status === "ready" ? zip.backup : null;
  const restorable =
    backup?.projects.filter((p) => p.problem === null).length ?? 0;
  // the Import route has two steps: Source, then Review with Back and Create (F-319, UX-61)
  const [step, setStep] = useState<"source" | "review">(
    props.initialStep ?? "source",
  );
  const reviewing = route === "import" && step === "review";
  // a GitHub Review was asked for: the Review step opens once the repository has been listed
  const [wantReview, setWantReview] = useState(false);
  useEffect(() => {
    if (!wantReview) return;
    if (github.state.status === "ready") {
      setWantReview(false);
      setStep("review");
    } else if (github.state.status === "failed") setWantReview(false);
  }, [wantReview, github.state]);
  // what a failed GitHub download offers; shown with the inline message
  const [failure, setFailure] = useState<Omit<
    ImportErrorView,
    "message"
  > | null>(null);
  // focus to move once the step has rendered
  const focusAfter = useRef<string | null>(null);
  useEffect(() => {
    if (focusAfter.current === null) return;
    modal.ref.current?.querySelector<HTMLElement>(focusAfter.current)?.focus();
    focusAfter.current = null;
  });
  const goTo = (next: "source" | "review", focus?: string) => {
    modal.setError(null);
    setFailure(null);
    focusAfter.current = focus ?? null;
    setStep(next);
  };
  const chooseRoute = (next: NewProjectRoute) => {
    if (next !== route) {
      zipView.reset();
      github.reset();
    }
    setStep("source");
    setChosenRoute(next);
    props.onRouteChange?.(next);
  };
  const chooseSource = (next: ImportSource) => {
    if (next === "github") zipView.reset();
    else github.reset();
    setStep("source");
    setSource(next);
  };

  const submitGithub = async () => {
    const { state } = github;
    const normalised = normaliseProjectName(name);
    if (normalised === null) {
      modal.setError(`Enter a name of 1 to ${PROJECT_NAME_MAX} characters.`);
      return;
    }
    if (step === "source" || state.status !== "ready") {
      modal.setError(null);
      setWantReview(true);
      await github.review();
      return;
    }
    const problem = githubImportProblem(state.plan);
    if (problem !== null) {
      // a limit breached: the ignore list on this Review step is the way out
      setFailure({
        title: "Repository too large",
        actions: ["add-ignore"],
      });
      modal.setError(problem);
      return;
    }
    setFailure(null);
    const controller = new AbortController();
    abort.current = controller;
    setProgress({ done: 0, total: state.plan.files.length });
    await modal.run(async () => {
      try {
        await props.onImportGithub(
          {
            name: normalised,
            languageVersion,
            review: state.review,
            plan: state.plan,
          },
          {
            signal: controller.signal,
            onProgress: (done, total) => setProgress({ done, total }),
          },
        );
      } catch (failure) {
        setProgress(null);
        const { repo, ref } = state.review.input;
        const view = importErrorView(failure, {
          repo: repoSlug(repo),
          ref,
        });
        setFailure(view);
        throw new Error(view.message);
      }
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (backup !== null && zip.status === "ready") {
      if (restorable === 0) {
        modal.setError(
          "Nothing to restore: no project in this backup can be restored.",
        );
        return;
      }
      const { id } = zip;
      await modal.run(() => props.onRestore(id));
      return;
    }
    if (route === "restore") {
      modal.setError(
        zip.status === "ready"
          ? NOT_A_BACKUP
          : "Choose a backup file to restore.",
      );
      return;
    }
    if (githubSelected) {
      await submitGithub();
      return;
    }
    const createRepository = props.onCreateRepository;
    const offered =
      createRepository !== undefined &&
      created === null &&
      account.mode !== "none" &&
      (route === "blank" || route === "template");
    const outcome = submitOutcome(
      {
        name,
        languageVersion,
        route,
        templateId,
        publishDocs,
        metroMap,
        zip,
        ...(offered ? { repo: repoForm } : {}),
      },
      templates,
    );
    if ("reload" in outcome) {
      modal.setError(null);
      reload();
      return;
    }
    if ("error" in outcome) {
      if (outcome.field === undefined) modal.setError(outcome.error);
      else {
        modal.setError(null);
        setRepoProblem({
          message: outcome.error,
          field: outcome.field,
          signIn: false,
        });
      }
      return;
    }
    // Source goes on to Review; Create is pressed there (F-319)
    if (route === "import" && step === "source") {
      goTo("review");
      return;
    }
    const { repository, ...request } = outcome.request;
    // one controller for the whole submit: closing the dialog aborts the repository creation and the read that follows it
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    // a created repository is linked only on the routes that offer the option (ADR 0125 points 1 and 8)
    const linking =
      created !== null && (route === "blank" || route === "template");
    if (!linking && repository === undefined) {
      await modal.run(() => props.onCreate(request, signal));
      return;
    }
    // the repository first; if the project then fails, `created` is kept so a retry doesn't create it twice (ADR 0125 point 2)
    await modal.run(async () => {
      let made = created;
      if (
        made === null &&
        repository !== undefined &&
        createRepository !== undefined
      ) {
        setRepoProblem(null);
        setRepoStep({
          step: "creating",
          slug: `${repository.owner}/${repository.name}`,
        });
        try {
          made = await createRepository(repository, signal);
        } catch (failure) {
          const problem = createRepoProblem(failure, {
            owner: repository.owner,
            name: repository.name,
            org:
              account.login !== null &&
              !ownsAsUser(repository.owner, account.login),
            studio: account.mode === "studio",
          });
          if (problem.field === null && !problem.signIn)
            throw new Error(problem.message);
          // the message sits on its field (or beside Sign in), so the dialog's alert stays empty
          setRepoProblem(problem);
          throw new Error("");
        } finally {
          setRepoStep(null);
        }
        setCreated(made);
      }
      if (made === null) return;
      setRepoStep({ step: "reading", slug: made.fullName });
      try {
        await props.onCreate({ ...request, github: made }, signal);
      } finally {
        setRepoStep(null);
      }
    });
  };

  const primary =
    route === "restore"
      ? modal.busy
        ? "Restoring…"
        : backup !== null
          ? `Restore ${plural(restorable, "project", "projects")}`
          : "Restore"
      : route === "import" && !reviewing
        ? "Review"
        : modal.busy
          ? githubSelected
            ? "Importing…"
            : "Creating…"
          : reviewing
            ? "Create"
            : "Create project";
  return (
    <dialog
      ref={modal.ref}
      className="dialog new-project-dialog"
      aria-labelledby={titleId}
      onClose={props.onClose}
    >
      <form onSubmit={submit}>
        <DialogHead titleId={titleId} title="New project" />
        <div className="new-project-panes">
          <div
            className="new-project-routes"
            role="radiogroup"
            aria-labelledby={`${ids}-routes`}
          >
            <div id={`${ids}-routes`} className="caps">
              How to start
            </div>
            {ROUTES.map(({ route: value, label }) => (
              <label className="tree-row" key={value}>
                <input
                  type="radio"
                  className="choice-input"
                  name={`${ids}-route`}
                  checked={route === value}
                  onChange={() => chooseRoute(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="dialog-body">
            {route === "template" ? (
              <>
                <h3 className="caps">Template</h3>
                {templates.status === "loading" ? (
                  <LoadingState>Loading templates…</LoadingState>
                ) : null}
                {templates.status === "error" ? (
                  <ErrorState>Templates couldn't be loaded.</ErrorState>
                ) : null}
                {list === null ? null : (
                  <div
                    className="card-pick-grid"
                    role="radiogroup"
                    aria-label="Template"
                  >
                    {list.templates.map((template) => (
                      <TemplateCard
                        key={template.id}
                        template={template}
                        checked={templateId === template.id}
                        name={`${ids}-template`}
                        onChoose={setChosen}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : null}
            {route === "restore" ? (
              <RestoreSection view={zipView} busy={modal.busy} />
            ) : null}
            {backup !== null ? <BackupSummaryView backup={backup} /> : null}
            {route === "import" && !reviewing ? (
              <ImportSection
                view={zipView}
                github={github}
                source={source}
                busy={modal.busy}
                account={account}
                onSource={chooseSource}
                onSignIn={signIn}
              />
            ) : null}
            {reviewing ? (
              <ImportReview source={source} zip={zipView} github={github} />
            ) : null}
            {route === "restore" ? null : (
              <>
                <FormRow
                  label="Name"
                  help="Used for the folder and the exported zip"
                >
                  {(c) => (
                    <input
                      id={c.id}
                      aria-describedby={c.describedBy}
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      onFocus={(event) => event.target.select()}
                      data-autofocus
                      maxLength={PROJECT_NAME_MAX * 2}
                      required
                    />
                  )}
                </FormRow>
                <FormRow label="Nextflow version">
                  {(c) => (
                    <Select
                      id={c.id}
                      aria-labelledby={c.labelId}
                      className="new-project-version"
                      value={languageVersion}
                      options={props.languageVersions.map((version) => ({
                        value: version,
                        label: version,
                      }))}
                      onChange={setLanguageVersion}
                    />
                  )}
                </FormRow>
              </>
            )}
            {route === "blank" || route === "template" ? (
              <FormRow label="Options">
                {() => (
                  <div className="new-project-options">
                    <div className="dialog-option">
                      <label>
                        <input
                          type="checkbox"
                          checked={publishDocs}
                          onChange={(event) =>
                            setPublishDocs(event.target.checked)
                          }
                          aria-describedby={`${ids}-docs-description`}
                        />
                        Publish docs to GitHub Pages
                      </label>
                      <span className="muted" id={`${ids}-docs-description`}>
                        Adds docs/usage.md, docs/output.md and a GitHub Actions
                        workflow that builds documentation with nf-docs and
                        publishes it to GitHub Pages.{" "}
                        <a
                          href="https://github.com/ewels/nf-docs"
                          target="_blank"
                          rel="noreferrer"
                        >
                          About nf-docs
                        </a>
                        .
                      </span>
                    </div>
                    <div className="dialog-option">
                      <label>
                        <input
                          type="checkbox"
                          checked={metroMap}
                          onChange={(event) =>
                            setMetroMap(event.target.checked)
                          }
                          aria-describedby={`${ids}-metro-description`}
                        />
                        Generate metro map
                      </label>
                      <span className="muted" id={`${ids}-metro-description`}>
                        Adds assets/metro_map.mmd, drawn from the entry
                        workflow, and keeps it in step.{" "}
                        <a
                          href="https://github.com/seqeralabs/nf-metro"
                          target="_blank"
                          rel="noreferrer"
                        >
                          About nf-metro
                        </a>
                        .
                      </span>
                    </div>
                    {props.onCreateRepository === undefined ? null : (
                      <CreateRepoOption
                        account={account}
                        form={repoForm}
                        created={created}
                        problem={repoProblem}
                        busy={modal.busy}
                        onChange={changeRepo}
                        signIn={repoProblem?.signIn === true}
                        onSignIn={signIn}
                      />
                    )}
                  </div>
                )}
              </FormRow>
            ) : null}
            {/* one live region that stays in the page, so the progress is announced */}
            <p className="muted" role="status">
              {repoStep !== null
                ? repoStep.step === "creating"
                  ? `Creating ${repoStep.slug} on GitHub…`
                  : `Reading ${repoStep.slug} from GitHub…`
                : modal.busy && githubSelected && progress !== null
                  ? progress.done < progress.total
                    ? `Downloading ${progress.done} of ${progress.total} files…`
                    : "Importing…"
                  : null}
            </p>
            {modal.error && failure !== null && githubSelected ? (
              <ImportErrorNote
                view={{ ...failure, message: modal.error }}
                // a download or limit failure has no Open on GitHub action
                repo=""
                onRetry={() => void submitGithub()}
                onChangeRef={() => goTo("source", '[data-field="ref"]')}
                onAddIgnore={() => goTo("review", ".import-ignore")}
                onSignIn={signIn}
              />
            ) : modal.error ? (
              <p className="dialog-error" role="alert">
                {modal.error}
              </p>
            ) : null}
          </div>
        </div>
        <DialogFooter hint="Stored in this browser only">
          {reviewing ? (
            <button
              className="btn btn-ghost"
              type="button"
              disabled={modal.busy}
              onClick={() => goTo("source")}
            >
              Back
            </button>
          ) : null}
          {modal.busy && githubSelected ? (
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => abort.current?.abort()}
            >
              Cancel import
            </button>
          ) : (
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => modal.ref.current?.close()}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={modal.busy || github.state.status === "checking"}
          >
            {primary}
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
