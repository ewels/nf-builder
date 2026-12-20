// The GitHub route of Include pipeline (F-414, IO-23, ADR 0128): the two fields, the three-phase download that ends in a
// review, the ticks on that review, and the include itself. One per dialog; its downloads are aborted when the dialog goes,
// and signing in or out drops them, as the New project dialog's GitHub import does (F-401).
import type {
  ConfigParamRead,
  PipelineReviewResult,
  Point,
} from "@nf-builder/engine";
import { parseRepoInput, repoSlug } from "@nf-builder/sources/github";
import { useEffect, useRef, useState } from "react";
import { canvasStore, type PaletteAddOutcome } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { useGithubAccount } from "../github/account-store";
import { githubClient } from "../import/github-import";
import { type ImportErrorView, importErrorView } from "../import/messages";
import {
  fetchConfigs,
  fetchEntry,
  fetchRest,
  type ListedPipeline,
  listPipeline,
  PipelineImportError,
} from "../import/pipeline-import";

type Downloaded = Parameters<typeof fetchConfigs>[2];

export type PipelineState =
  | { readonly status: "idle" }
  | { readonly status: "checking"; readonly slug: string }
  | {
      readonly status: "downloading";
      readonly slug: string;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly status: "reviewing";
      readonly listed: ListedPipeline;
      /** Entry script and configs downloaded so far; the buffers are the page's own copies. */
      readonly files: Downloaded;
      readonly review: PipelineReviewResult;
      /** The ticked config files, repository-relative. */
      readonly ticked: ReadonlySet<string>;
      /** Declarations the user unticked; the rest of the offered ones are ticked. */
      readonly declined: ReadonlySet<string>;
      /** Set while the rest is downloaded and applied. */
      readonly progress: {
        readonly done: number;
        readonly total: number;
      } | null;
    }
  | ({ readonly status: "failed"; readonly repo: string } & ImportErrorView)
  | { readonly status: "refused"; readonly message: string };

export interface GithubPipelineView {
  readonly state: PipelineState;
  readonly repo: string;
  readonly ref: string;
  setRepo(text: string): void;
  setRef(text: string): void;
  review(): Promise<void>;
  include(): Promise<void>;
  toggleConfig(path: string): void;
  toggleDeclare(name: string): void;
  /** Back to step 1; the downloads are kept for the same repository and ref. */
  back(): void;
  /** Aborts what is downloading. */
  cancel(): void;
}

/** The declarations the ticked config files make worth offering: `declare` reads of at least one of them. */
export function offeredDeclarations(
  review: Pick<PipelineReviewResult, "reads">,
  ticked: ReadonlySet<string>,
): readonly ConfigParamRead[] {
  return review.reads.filter(
    (r) => r.kind === "declare" && r.configs.some((c) => ticked.has(c)),
  );
}

/** The names to declare: the offered declarations the user hasn't unticked. */
export function chosenDeclarations(
  review: Pick<PipelineReviewResult, "reads">,
  ticked: ReadonlySet<string>,
  declined: ReadonlySet<string>,
): readonly string[] {
  return offeredDeclarations(review, ticked)
    .map((r) => r.name)
    .filter((name) => !declined.has(name));
}

const flip = (set: ReadonlySet<string>, value: string): Set<string> => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

export function useGithubPipeline(
  at: Point | null,
  onIncluded: (outcome: Extract<PaletteAddOutcome, { ok: true }>) => void,
): GithubPipelineView {
  const [repo, setRepoText] = useState("");
  const [ref, setRefText] = useState("");
  const [state, setState] = useState<PipelineState>({ status: "idle" });
  const held = useRef<{ key: string; state: PipelineState } | null>(null);
  const run = useRef(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const edited = () => {
    run.current += 1;
    controller.current?.abort();
    held.current = null;
    setState({ status: "idle" });
  };
  // a review made with one identity is never downloaded with another
  const identity = useGithubAccount((s) => s.identity());
  const seen = useRef(identity);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `edited` only touches refs and a state setter; `identity` is the trigger
  useEffect(() => {
    if (seen.current === identity) return;
    seen.current = identity;
    edited();
  }, [identity]);

  const key = `${repo.trim()}\n${ref.trim()}`;
  return {
    state,
    repo,
    ref,
    setRepo(text) {
      setRepoText(text);
      edited();
    },
    setRef(text) {
      setRefText(text);
      edited();
    },
    cancel() {
      run.current += 1;
      controller.current?.abort();
    },
    back() {
      run.current += 1;
      controller.current?.abort();
      setState((current) => {
        if (current.status === "reviewing")
          held.current = { key, state: current };
        return { status: "idle" };
      });
    },
    toggleConfig(path) {
      setState((s) =>
        s.status === "reviewing" ? { ...s, ticked: flip(s.ticked, path) } : s,
      );
    },
    toggleDeclare(name) {
      setState((s) =>
        s.status === "reviewing"
          ? { ...s, declined: flip(s.declined, name) }
          : s,
      );
    },
    async review() {
      const kept = held.current;
      if (kept?.key === key) {
        held.current = null;
        setState({
          ...(kept.state as Extract<PipelineState, { status: "reviewing" }>),
          progress: null,
        });
        return;
      }
      const mine = ++run.current;
      const parsed = parseRepoInput(repo, ref);
      const name = "error" in parsed ? repo.trim() : repoSlug(parsed.repo);
      const workspace = getEngine();
      const control = new AbortController();
      controller.current?.abort();
      controller.current = control;
      const progress = (done: number, total: number) => {
        if (mine === run.current)
          setState({ status: "downloading", slug: name, done, total });
      };
      try {
        setState({ status: "checking", slug: name });
        const client = githubClient();
        const listed = await listPipeline(
          client,
          { repo, ref },
          control.signal,
        );
        if (mine !== run.current) return;
        const label = repoSlug(listed.review.input.repo);
        const entry = await fetchEntry(
          client,
          listed,
          (paths, files) => workspace.pipelineEntry({ paths, files, label }),
          { signal: control.signal, onProgress: progress },
        );
        if (mine !== run.current) return;
        if ("refused" in entry) {
          setState({ status: "refused", message: entry.refused });
          return;
        }
        const files = await fetchConfigs(client, listed, entry.files, {
          signal: control.signal,
          onProgress: progress,
        });
        if (mine !== run.current) return;
        const reviewed = await workspace.pipelineReview({
          target: targetOf(),
          name: listed.review.input.repo.name,
          paths: listed.plan.files.map((f) => f.path),
          files,
          label,
        });
        if (mine !== run.current) return;
        if ("ok" in reviewed) {
          setState({ status: "refused", message: reviewed.message });
          return;
        }
        setState({
          status: "reviewing",
          listed,
          files,
          review: reviewed,
          ticked: new Set(
            reviewed.configs.filter((c) => c.ticked).map((c) => c.path),
          ),
          declined: new Set(),
          progress: null,
        });
      } catch (error) {
        if (mine !== run.current) return;
        if (error instanceof PipelineImportError) {
          setState({ status: "refused", message: error.message });
          return;
        }
        setState({
          status: "failed",
          ...importErrorView(error, {
            repo: name,
            ref: "error" in parsed ? null : parsed.ref,
          }),
          repo: name,
        });
      }
    },
    async include() {
      if (state.status !== "reviewing" || state.progress !== null) return;
      const current = state;
      const mine = ++run.current;
      const control = new AbortController();
      controller.current?.abort();
      controller.current = control;
      const total = current.listed.plan.files.length;
      const progress = (done: number) => {
        if (mine === run.current)
          setState({ ...current, progress: { done, total } });
      };
      progress(current.files.length);
      try {
        const all = await fetchRest(
          githubClient(),
          current.listed,
          current.files,
          {
            signal: control.signal,
            onProgress: progress,
          },
        );
        if (mine !== run.current) return;
        const outcome = await canvasStore.getState().includeGithubPipeline({
          tab: canvasStore.getState().activeTab ?? "",
          at,
          repo: current.listed.review.input.repo,
          files: all,
          choices: {
            configs: [...current.ticked].sort(),
            declare: [
              ...chosenDeclarations(
                current.review,
                current.ticked,
                current.declined,
              ),
            ],
          },
        });
        if (mine !== run.current) return;
        if (outcome.ok) onIncluded(outcome);
        else setState({ status: "refused", message: outcome.message });
      } catch (error) {
        if (mine !== run.current) return;
        const parsed = parseRepoInput(repo, ref);
        setState({
          status: "failed",
          ...importErrorView(error, {
            repo: "error" in parsed ? repo.trim() : repoSlug(parsed.repo),
            ref: "error" in parsed ? null : parsed.ref,
          }),
          repo: "error" in parsed ? repo.trim() : repoSlug(parsed.repo),
        });
      }
    },
  };
}

/** The workflow tab the pipeline is included into. */
function targetOf(): { path: string; workflow: string | null } {
  const { tabs, activeTab } = canvasStore.getState();
  const tab = tabs.find((t) => t.id === activeTab);
  if (tab === undefined || tab.kind !== "workflow")
    throw new PipelineImportError(
      "Open a workflow to include a pipeline in. Nothing was changed.",
    );
  return { path: tab.path, workflow: tab.workflow };
}
