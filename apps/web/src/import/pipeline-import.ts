// The GitHub route of Include pipeline on the main thread (F-414, IO-23, ADR 0128): list a repository, then download it in
// three phases so a repository that can't be included is refused after two files. The worker never sees this module (the
// `web-worker-no-github-client` rule): it gets bytes through `WorkspaceApi.pipelineEntry`, `pipelineReview` and
// `importPipelinePlan`. Each file is downloaded once over the three phases.
import type { EngineRefusal, PipelineEntryResult } from "@nf-builder/engine";
import { reviewedConfigs } from "@nf-builder/engine";
import type { ImportPlan } from "@nf-builder/sources";
import {
  type DownloadedFile,
  type GithubClient,
  repoSlug,
} from "@nf-builder/sources/github";
import {
  DEFAULT_IGNORE,
  formatBytes,
  formatCount,
} from "@nf-builder/sources/import";
import {
  type Review,
  type ReviewRequest,
  replan,
  review,
} from "./github-import";

/** The default ignore list plus the folder nf-builder writes itself; not editable on this route. */
export const PIPELINE_IGNORE = `${DEFAULT_IGNORE}/.nf-builder/\n`;

/** What `GithubClient.download` takes: an abort signal and a progress callback. */
export type DownloadOptions = NonNullable<
  Parameters<GithubClient["download"]>[3]
>;

const ROOT_CONFIG = "nextflow.config";
const ENTRY = "main.nf";

/** A repository that can't be imported, with the sentence the dialog shows. */
export class PipelineImportError extends Error {}

export interface ListedPipeline {
  readonly review: Review;
  /** What the import would write: the listing under `PIPELINE_IGNORE`. */
  readonly plan: ImportPlan;
}

/** Lists the repository (two API requests, no downloads) and plans it; refuses an over-limit or empty plan. */
export async function listPipeline(
  client: GithubClient,
  req: ReviewRequest,
  signal?: AbortSignal,
): Promise<ListedPipeline> {
  const r = await review(client, req, signal);
  const plan = replan(r, PIPELINE_IGNORE);
  const label = repoSlug(r.input.repo);
  if (plan.breaches.length > 0)
    throw new PipelineImportError(
      `${label} is over the import limit (${formatCount(plan.summary.files)} files, ${formatBytes(plan.summary.bytes)}). Nothing was changed.`,
    );
  if (plan.files.length === 0)
    throw new PipelineImportError(
      `${label} has no files to import. Nothing was changed.`,
    );
  return { review: r, plan };
}

const have = (files: readonly DownloadedFile[]) =>
  new Set(files.map((f) => f.path));

/** Downloads `paths` (those in the plan and not in `done`), in plan order; no request for none. */
async function fetchPaths(
  client: GithubClient,
  listed: ListedPipeline,
  paths: ReadonlySet<string>,
  done: readonly DownloadedFile[],
  o: DownloadOptions,
): Promise<DownloadedFile[]> {
  const got = have(done);
  const files = listed.plan.files.filter(
    (f) => paths.has(f.path) && !got.has(f.path),
  );
  if (files.length === 0) return [];
  const { repo } = listed.review.input;
  return client.download(repo, listed.review.listing.sha, files, o);
}

const planPaths = (listed: ListedPipeline) =>
  listed.plan.files.map((f) => f.path);

/**
 * Phase 1: the root `nextflow.config` and `main.nf` (those listed), then `check`; when it asks for another script (the
 * manifest's `mainScript`) that is downloaded and `check` asked once more. A refusal stops here with its message; asking for
 * a script twice throws. `files` is everything downloaded so far.
 */
export async function fetchEntry(
  client: GithubClient,
  listed: ListedPipeline,
  check: (
    paths: readonly string[],
    files: readonly DownloadedFile[],
  ) => Promise<PipelineEntryResult | EngineRefusal>,
  o: DownloadOptions,
): Promise<
  | { readonly entry: string; readonly files: readonly DownloadedFile[] }
  | { readonly refused: string }
> {
  const paths = planPaths(listed);
  let files = await fetchPaths(
    client,
    listed,
    new Set([ROOT_CONFIG, ENTRY]),
    [],
    o,
  );
  let result = await check(paths, files);
  if ("ok" in result) return { refused: result.message };
  if (result.kind === "needs") {
    files = [
      ...files,
      ...(await fetchPaths(client, listed, new Set([result.path]), files, o)),
    ];
    result = await check(paths, files);
    if ("ok" in result) return { refused: result.message };
    if (result.kind === "needs")
      throw new PipelineImportError(
        `${repoSlug(listed.review.input.repo)}'s entry script ${result.path} couldn't be read.`,
      );
  }
  return { entry: result.path, files };
}

/** Phase 2: the reviewed configs (`reviewedConfigs`) not downloaded yet. Returns `have` and the new files. */
export async function fetchConfigs(
  client: GithubClient,
  listed: ListedPipeline,
  done: readonly DownloadedFile[],
  o: DownloadOptions,
): Promise<readonly DownloadedFile[]> {
  const more = await fetchPaths(
    client,
    listed,
    new Set(reviewedConfigs(planPaths(listed))),
    done,
    o,
  );
  return [...done, ...more];
}

/**
 * Phase 3, after the user confirms: every file not downloaded yet. Progress counts all the plan's files, the earlier phases'
 * included. Returns every file, in the order downloaded.
 */
export async function fetchRest(
  client: GithubClient,
  listed: ListedPipeline,
  done: readonly DownloadedFile[],
  o: DownloadOptions,
): Promise<readonly DownloadedFile[]> {
  const total = listed.plan.files.length;
  const more = await fetchPaths(
    client,
    listed,
    new Set(planPaths(listed)),
    done,
    {
      ...(o.signal === undefined ? {} : { signal: o.signal }),
      onProgress: (n) => o.onProgress?.(done.length + n, total),
    },
  );
  return [...done, ...more];
}
