// The New project dialog (F-203, UX-60): name, Nextflow version, Start blank or From a template, Publish docs, and the
// projects stored in this browser. A native <dialog> opened modally; native controls only, so it works by keyboard
// (QA-10, QA-11) and inside a cross-origin frame (ADR 0044). An error shows inline and the dialog stays open.
import { BLANK_TEMPLATE, type TemplateList } from "@nf-builder/engine";
import { type ImportSummary, importProblem } from "@nf-builder/sources";
import { repoSlug } from "@nf-builder/sources/github";
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { BackupSummaryView } from "../import/backup-summary";
import {
  githubImportProblem,
  githubProjectName,
} from "../import/github-import";
import { ImportErrorActions } from "../import/import-error-actions";
import { plural } from "../import/import-summary";
import { type ImportErrorAction, importErrorView } from "../import/messages";
import type { GithubImportView } from "../import/use-github-import";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { Select } from "../ui/select";
import { ErrorState, LoadingState } from "../ui/state";
import {
  DEFAULT_PROJECT_NAME,
  normaliseProjectName,
  PROJECT_NAME_MAX,
} from "../workspace/project-name";
import type { ImportChoice, ProjectMeta } from "../workspace/types";
import { ImportReview } from "./import-review";
import { ImportSection, type ImportSource } from "./import-section";
import { useModal } from "./project-dialogs";
import type { GithubImportRun } from "./project-store";
import type { TemplatesView } from "./templates";
import {
  type ZipImportState,
  type ZipImportView,
  zipProjectName,
} from "./zip-import";

export type NewProjectRoute = "blank" | "template" | "import";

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
}

export interface NewProjectForm {
  readonly name: string;
  readonly languageVersion: string;
  readonly route: NewProjectRoute;
  readonly templateId: string | null;
  readonly publishDocs: boolean;
  readonly metroMap: boolean;
  readonly zip: ZipImportState;
}

/** The request for a filled-in form, or the message to show when it can't be made. */
export function newProjectRequest(
  form: NewProjectForm,
  list: TemplateList | null,
): NewProjectRequest | { readonly error: string } {
  const name = normaliseProjectName(form.name);
  if (name === null)
    return { error: `Enter a name of 1 to ${PROJECT_NAME_MAX} characters.` };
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
  return {
    name,
    languageVersion: form.languageVersion,
    template,
    publishDocs: form.publishDocs,
    metroMap: form.metroMap,
  };
}

/** What Create does: send a request, show a message, or ask for the template list again after it failed. */
export type SubmitOutcome =
  | { readonly request: NewProjectRequest }
  | { readonly error: string }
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

export interface NewProjectDialogProps {
  readonly languageVersions: readonly string[];
  /** The template hook (`useTemplates`), called with the version chosen in the dialog. */
  readonly useTemplates: (version: string) => TemplatesView;
  readonly projects: readonly ProjectMeta[];
  readonly currentId: string | null;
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
  onCreate(request: NewProjectRequest): Promise<void>;
  /** Restores the staged backup as new projects (F-406). */
  onRestore(id: string): Promise<void>;
  /** Downloads, stores and opens a reviewed repository (F-401). Rejects with a `GithubError` or an `Error`. */
  onImportGithub(
    run: GithubImportRun,
    o: { signal: AbortSignal; onProgress(done: number, total: number): void },
  ): Promise<void>;
  onOpen(id: string): Promise<void>;
  onClose(): void;
}

export function NewProjectDialog(props: NewProjectDialogProps): JSX.Element {
  const modal = useModal(props.onClose);
  const ids = useId();
  const titleId = `${ids}-title`;
  const projectsId = `${ids}-projects`;
  const [name, setName] = useState(DEFAULT_PROJECT_NAME);
  const [languageVersion, setLanguageVersion] = useState(
    props.languageVersions[0] ?? "",
  );
  const { state: templates, reload } = props.useTemplates(languageVersion);
  const [route, setRoute] = useState<NewProjectRoute>(props.initialRoute);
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
  // closing the dialog (Escape, Cancel, a route change) aborts a download still running (plan 2.2)
  useEffect(() => () => abort.current?.abort(), []);
  // the repository's name becomes the project name while the field still holds the default or the last name taken from a repository
  const [autoRepoName, setAutoRepoName] = useState(DEFAULT_PROJECT_NAME);
  const repoName = githubProjectName(github.repo);
  useEffect(() => {
    if (repoName === null) return;
    setName((current) => (current === autoRepoName ? repoName : current));
    setAutoRepoName(repoName);
  }, [repoName, autoRepoName]);
  const githubSelected = route === "import" && source === "github";
  // a staged backup is restored, not created: the dialog drops the name, version and ignore list (F-406, UX-60)
  const backup =
    route === "import" && source === "zip" && zip.status === "ready"
      ? zip.backup
      : null;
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
  const [failure, setFailure] = useState<readonly ImportErrorAction[] | null>(
    null,
  );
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
    if (next !== "import") {
      zipView.reset();
      github.reset();
    }
    setStep("source");
    setRoute(next);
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
      setFailure(["add-ignore"]);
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
        setFailure(view.actions);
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
    if (githubSelected) {
      await submitGithub();
      return;
    }
    const outcome = submitOutcome(
      { name, languageVersion, route, templateId, publishDocs, metroMap, zip },
      templates,
    );
    if ("reload" in outcome) {
      modal.setError(null);
      reload();
      return;
    }
    if ("error" in outcome) {
      modal.setError(outcome.error);
      return;
    }
    // Source goes on to Review; Create is pressed there (F-319)
    if (route === "import" && step === "source") {
      goTo("review");
      return;
    }
    await modal.run(() => props.onCreate(outcome.request));
  };

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md new-project-dialog"
      aria-labelledby={titleId}
      onClose={props.onClose}
    >
      <form onSubmit={submit}>
        <DialogHead
          titleId={titleId}
          title={backup === null ? "New project" : "Restore backup"}
          onClose={() => modal.ref.current?.close()}
        />
        <div className="dialog-body">
          {backup === null ? (
            <>
              <label className="dialog-field">
                <span>Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onFocus={(event) => event.target.select()}
                  data-autofocus
                  maxLength={PROJECT_NAME_MAX * 2}
                  required
                />
              </label>
              <div className="dialog-field">
                <span id={`${ids}-version`}>Nextflow version</span>
                <Select
                  aria-labelledby={`${ids}-version`}
                  value={languageVersion}
                  options={props.languageVersions.map((version) => ({
                    value: version,
                    label: version,
                  }))}
                  onChange={setLanguageVersion}
                />
              </div>
            </>
          ) : null}
          {reviewing ? (
            <ImportReview source={source} zip={zipView} github={github} />
          ) : (
            <>
              <fieldset className="dialog-group">
                <legend>How to start</legend>
                <label className="dialog-choice">
                  <input
                    type="radio"
                    name={`${ids}-route`}
                    checked={route === "blank"}
                    onChange={() => chooseRoute("blank")}
                  />
                  <span>Start blank</span>
                </label>
                <label className="dialog-choice">
                  <input
                    type="radio"
                    name={`${ids}-route`}
                    checked={route === "template"}
                    onChange={() => chooseRoute("template")}
                  />
                  <span>From a template</span>
                </label>
                <label className="dialog-choice">
                  <input
                    type="radio"
                    name={`${ids}-route`}
                    checked={route === "import"}
                    onChange={() => chooseRoute("import")}
                  />
                  <span>Import</span>
                </label>
              </fieldset>
              {route === "import" ? (
                <ImportSection
                  view={zipView}
                  github={github}
                  source={source}
                  busy={modal.busy}
                  onSource={chooseSource}
                />
              ) : null}
              {route === "template" ? (
                <fieldset className="dialog-group">
                  <legend>Template</legend>
                  {templates.status === "loading" ? (
                    <LoadingState>Loading templates…</LoadingState>
                  ) : null}
                  {templates.status === "error" ? (
                    <ErrorState>Templates couldn't be loaded.</ErrorState>
                  ) : null}
                  {list?.templates.map((template) => (
                    <div className="dialog-choice" key={template.id}>
                      <input
                        type="radio"
                        id={`${ids}-t-${template.id}`}
                        name={`${ids}-template`}
                        checked={templateId === template.id}
                        onChange={() => setChosen(template.id)}
                        aria-describedby={`${ids}-d-${template.id}`}
                      />
                      <label htmlFor={`${ids}-t-${template.id}`}>
                        {template.name}
                      </label>
                      <span
                        className="muted dialog-description"
                        id={`${ids}-d-${template.id}`}
                      >
                        {template.description}
                      </span>
                    </div>
                  ))}
                </fieldset>
              ) : null}
              {backup !== null ? <BackupSummaryView backup={backup} /> : null}
              {route === "import" ? null : (
                <div className="dialog-choice">
                  <input
                    type="checkbox"
                    id={`${ids}-docs`}
                    checked={publishDocs}
                    onChange={(event) => setPublishDocs(event.target.checked)}
                    aria-describedby={`${ids}-docs-description`}
                  />
                  <label htmlFor={`${ids}-docs`}>
                    Publish docs to GitHub Pages
                  </label>
                  <span
                    className="muted dialog-description"
                    id={`${ids}-docs-description`}
                  >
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
                    . Takes effect in a later version.
                  </span>
                </div>
              )}
              {route === "import" ? null : (
                <div className="dialog-choice">
                  <input
                    type="checkbox"
                    id={`${ids}-metro`}
                    checked={metroMap}
                    onChange={(event) => setMetroMap(event.target.checked)}
                    aria-describedby={`${ids}-metro-description`}
                  />
                  <label htmlFor={`${ids}-metro`}>Generate metro map</label>
                  <span
                    className="muted dialog-description"
                    id={`${ids}-metro-description`}
                  >
                    Adds assets/metro_map.mmd, drawn from the entry workflow
                    with nf-metro, renders it to docs/images/metro_map.svg, sets
                    manifest.diagram and shows the map in the README.{" "}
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
              )}
              <section className="dialog-projects" aria-labelledby={projectsId}>
                <h3 id={projectsId}>Projects in this browser</h3>
                {props.projects.length === 0 ? (
                  <p className="muted">No projects in this browser yet.</p>
                ) : (
                  <div className="project-list">
                    {props.projects.map((project) => (
                      <button
                        type="button"
                        key={project.id}
                        className="project-item"
                        aria-current={
                          project.id === props.currentId ? "true" : undefined
                        }
                        disabled={modal.busy}
                        onClick={() =>
                          modal.run(() => props.onOpen(project.id))
                        }
                      >
                        {project.name}
                      </button>
                    ))}
                  </div>
                )}
                <p className="muted">
                  Projects are stored in this browser only. Clearing site data
                  deletes them.
                </p>
              </section>
            </>
          )}
          {/* one live region that stays in the page, so the progress is announced */}
          <p className="muted" role="status">
            {modal.busy && githubSelected && progress !== null
              ? progress.done < progress.total
                ? `Downloading ${progress.done} of ${progress.total} files…`
                : "Importing…"
              : null}
          </p>
          {modal.error ? (
            <p className="dialog-error" role="alert">
              {modal.error}
            </p>
          ) : null}
          {modal.error && failure !== null && githubSelected ? (
            <ImportErrorActions
              actions={failure}
              // a download or limit failure has no Open on GitHub action
              repo=""
              onRetry={() => void submitGithub()}
              onChangeRef={() => goTo("source", '[data-field="ref"]')}
              onAddIgnore={() => goTo("review", ".import-ignore")}
            />
          ) : null}
        </div>
        <DialogFooter>
          {reviewing ? (
            <button
              className="btn btn-secondary"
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
            {backup !== null
              ? modal.busy
                ? "Restoring…"
                : `Restore ${plural(restorable, "project", "projects")}`
              : route === "import" && !reviewing
                ? "Review"
                : modal.busy
                  ? githubSelected
                    ? "Importing…"
                    : "Creating…"
                  : "Create"}
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
