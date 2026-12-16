import type { BaselineMode } from "../baseline/baseline.ts";
import type { PlanCandidate, PlannedFile } from "../import/plan.ts";
import {
  errorFromResponse,
  errorFromWrite,
  GithubError,
  type WriteCall,
} from "./errors.ts";
import type { RepoInput, RepoRef } from "./repo.ts";
import {
  blobUrl,
  branchRefUrl,
  commitUrl,
  GITHUB_BASES,
  type GithubBases,
  gitBlobsUrl,
  gitCommitsUrl,
  gitCommitUrl,
  gitTreesUrl,
  matchingBranchesUrl,
  orgReposUrl,
  rawUrl,
  refsUrl,
  repoUrl,
  tagRefUrl,
  treeUrl,
  updateBranchUrl,
  userReposUrl,
  userUrl,
} from "./urls.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface TreeEntry {
  readonly path: string;
  readonly mode: string;
  readonly type: "blob" | "tree" | "commit";
  readonly sha: string;
  readonly size: number | null;
}

export interface RepoListing {
  readonly repo: RepoRef;
  readonly ref: string | null;
  readonly sha: string;
  readonly entries: readonly TreeEntry[];
}

export interface DownloadedFile {
  readonly path: string;
  readonly bytes: ArrayBuffer;
}

export interface DownloadOptions {
  readonly signal?: AbortSignal;
  onProgress?(done: number, total: number): void;
}

export interface GithubUser {
  readonly login: string;
}

/** One entry of a tree write; `sha: null` deletes the path (ADR 0118 point 3). */
export interface TreeWrite {
  readonly path: string;
  readonly mode: BaselineMode;
  readonly type: "blob";
  readonly sha: string | null;
}

/** Where and how to create a repository (ADR 0125). */
export interface RepositoryRequest {
  readonly owner: string;
  /** true: POST /orgs/{owner}/repos; false: POST /user/repos. */
  readonly org: boolean;
  readonly name: string;
  readonly private: boolean;
}

export interface CreatedRepository {
  readonly owner: string;
  readonly name: string;
  /** "owner/name", what a project's source stores. */
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

export interface GithubClient {
  resolveRef(
    r: RepoRef,
    ref: string | null,
    signal?: AbortSignal,
  ): Promise<string>;
  listTree(r: RepoRef, sha: string, signal?: AbortSignal): Promise<TreeEntry[]>;
  list(input: RepoInput, signal?: AbortSignal): Promise<RepoListing>;
  download(
    r: RepoRef,
    sha: string,
    files: readonly PlannedFile[],
    o?: DownloadOptions,
  ): Promise<DownloadedFile[]>;
  /** GET {api}/user: checks a token (ADR 0114 point 2). */
  user(signal?: AbortSignal): Promise<GithubUser>;
  readonly authenticated: boolean;
  /** GET /repos/o/n. */
  repository(
    r: RepoRef,
    signal?: AbortSignal,
  ): Promise<{ readonly defaultBranch: string }>;
  /** The branch's commit, or null when there is no such branch. */
  branchHead(
    r: RepoRef,
    branch: string,
    signal?: AbortSignal,
  ): Promise<string | null>;
  /** Branch names (without refs/heads/) that start with `prefix`. */
  branchesWithPrefix(
    r: RepoRef,
    prefix: string,
    signal?: AbortSignal,
  ): Promise<string[]>;
  /** The tree SHA of a commit. */
  commitTree(r: RepoRef, commit: string, signal?: AbortSignal): Promise<string>;
  /** Whether a tag called `tag` exists. */
  tagExists(r: RepoRef, tag: string, signal?: AbortSignal): Promise<boolean>;
  /** Always base64 of exactly these bytes, so the blob SHA is the one computed locally. */
  createBlob(
    r: RepoRef,
    bytes: Uint8Array,
    signal?: AbortSignal,
  ): Promise<string>;
  createTree(
    r: RepoRef,
    baseTree: string,
    entries: readonly TreeWrite[],
    signal?: AbortSignal,
  ): Promise<string>;
  createCommit(
    r: RepoRef,
    c: {
      readonly message: string;
      readonly tree: string;
      readonly parents: readonly string[];
    },
    signal?: AbortSignal,
  ): Promise<{ readonly sha: string; readonly htmlUrl: string | null }>;
  /** PATCH with force: false. */
  updateBranch(
    r: RepoRef,
    branch: string,
    sha: string,
    signal?: AbortSignal,
  ): Promise<"updated" | "not-fast-forward">;
  createBranch(
    r: RepoRef,
    branch: string,
    sha: string,
    signal?: AbortSignal,
  ): Promise<"created" | "exists">;
  /** One blob's bytes by SHA (F-411 diffs). */
  readBlob(r: RepoRef, sha: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  /** POST with {name, private, auto_init: true}; never hash_algorithm (ADR 0125). */
  createRepository(
    r: RepositoryRequest,
    signal?: AbortSignal,
  ): Promise<CreatedRepository>;
}

export interface GithubClientOptions {
  readonly fetch: FetchLike;
  /** Sent as `Authorization: Bearer <token>` on API requests only (IO-15). Never logged or copied into an error (QA-33). */
  readonly token?: string;
  /** Default GITHUB_BASES; the Studio proxy passes same-origin bases (ADR 0115). */
  readonly bases?: GithubBases;
  /** Requests are authenticated by someone else (the Studio proxy): errors are marked authenticated, no header is sent. */
  readonly proxied?: boolean;
  /** Fetch credentials mode. Default "omit"; the Studio proxy uses "same-origin" (ADR 0116). */
  readonly credentials?: RequestCredentials;
  readonly concurrency?: number;
  readonly retryDelayMs?: number;
  sleep?(ms: number): Promise<void>;
}

const isAbort = (error: unknown): boolean =>
  (error as { name?: string } | null)?.name === "AbortError";

export function treeCandidates(entries: readonly TreeEntry[]): PlanCandidate[] {
  const out: PlanCandidate[] = [];
  for (const e of entries) {
    if (e.type === "commit")
      out.push({ path: e.path, size: null, kind: "submodule" });
    else if (e.type === "blob")
      out.push({
        path: e.path,
        size: e.size,
        kind: e.mode === "120000" ? "symlink" : "file",
        sha: e.sha,
      });
  }
  return out;
}

const JSON_ACCEPT = "application/vnd.github+json";

export function createGithubClient(o: GithubClientOptions): GithubClient {
  const bases = o.bases ?? GITHUB_BASES;
  const authenticated = o.token !== undefined || o.proxied === true;
  // one API request per file when requests are authenticated, else the raw host (F-401)
  const contents = authenticated ? "blobs" : "raw";
  const credentials = o.credentials ?? "omit";
  const concurrency = o.concurrency ?? 8;
  const retryDelayMs = o.retryDelayMs ?? 1000;
  const sleep =
    o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const readJson = async (res: Response): Promise<unknown> => {
    try {
      return await res.json();
    } catch {
      return null;
    }
  };

  async function get(
    url: string,
    accept: string,
    host: "api" | "raw",
    path: string | null,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    let res: Response;
    try {
      res = await o.fetch(url, {
        headers:
          o.token !== undefined && host === "api"
            ? { Accept: accept, Authorization: `Bearer ${o.token}` }
            : { Accept: accept },
        credentials,
        ...(signal === undefined ? {} : { signal }),
      });
    } catch (error) {
      if (isAbort(error) || signal?.aborted === true)
        throw new GithubError("aborted", "Cancelled.", {
          host,
          path,
          authenticated,
        });
      throw new GithubError("network", "Couldn't reach GitHub.", {
        host,
        path,
        authenticated,
      });
    }
    if (!res.ok) throw errorFromResponse(res, host, path, authenticated);
    return res;
  }

  const clean = (text: string): string =>
    o.token === undefined || o.token === ""
      ? text
      : text.split(o.token).join("[token]");

  /** A write: JSON in, JSON out. Errors carry no token and none of GitHub's text except `remoteMessage` (QA-33). */
  async function send(
    method: "POST" | "PATCH",
    url: string,
    payload: unknown,
    call: WriteCall,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      Accept: JSON_ACCEPT,
      "Content-Type": "application/json",
      ...(o.token === undefined ? {} : { Authorization: `Bearer ${o.token}` }),
    };
    let res: Response;
    try {
      res = await o.fetch(url, {
        method,
        headers,
        body: JSON.stringify(payload),
        credentials,
        ...(signal === undefined ? {} : { signal }),
      });
    } catch (error) {
      const detail = { host: "api" as const, path: null, authenticated };
      if (isAbort(error) || signal?.aborted === true)
        throw new GithubError("aborted", "Cancelled.", detail);
      throw new GithubError("network", "Couldn't reach GitHub.", detail);
    }
    const body = await readJson(res);
    if (!res.ok) {
      // with a token, GitHub's words are cleaned of it before anything truncates them (QA-33)
      const raw = body as { message?: unknown; errors?: unknown } | null;
      const safe =
        o.token === undefined || o.token === ""
          ? body
          : {
              message:
                typeof raw?.message === "string" ? clean(raw.message) : "",
              errors: (Array.isArray(raw?.errors) ? raw.errors : [])
                .map(
                  (e: unknown) => e as { message?: unknown; field?: unknown },
                )
                .filter((e) => typeof e?.message === "string")
                .map((e) => ({
                  message: clean(e.message as string),
                  ...(typeof e.field === "string"
                    ? { field: clean(e.field) }
                    : {}),
                })),
            };
      throw errorFromWrite(res, safe, call, authenticated);
    }
    return body;
  }

  const shaOf = (body: unknown, what: string): string => {
    const sha = (body as { sha?: unknown } | null)?.sha;
    if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha))
      throw new GithubError("unexpected", `GitHub returned no ${what} SHA.`, {
        authenticated,
      });
    return sha;
  };

  const base64 = (bytes: Uint8Array): string => {
    let out = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };

  async function resolveRef(
    r: RepoRef,
    ref: string | null,
    signal?: AbortSignal,
  ): Promise<string> {
    const res = await get(
      commitUrl(r, ref, bases),
      "application/vnd.github.sha",
      "api",
      null,
      signal,
    );
    const body = (await res.text()).trim();
    if (!/^[0-9a-f]{40}$/.test(body))
      throw new GithubError("unexpected", "GitHub returned no commit SHA.", {
        status: res.status,
      });
    return body;
  }

  async function listTree(
    r: RepoRef,
    sha: string,
    signal?: AbortSignal,
  ): Promise<TreeEntry[]> {
    const res = await get(
      treeUrl(r, sha, bases),
      JSON_ACCEPT,
      "api",
      null,
      signal,
    );
    let body: { truncated?: boolean; tree?: unknown };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new GithubError(
        "unexpected",
        "GitHub returned an unreadable tree.",
      );
    }
    if (body.truncated === true)
      throw new GithubError("truncated", "The listing is truncated.");
    if (!Array.isArray(body.tree))
      throw new GithubError("unexpected", "GitHub returned no tree.");
    return body.tree.map((e: unknown): TreeEntry => {
      if (typeof e !== "object" || e === null)
        throw new GithubError(
          "unexpected",
          "GitHub returned a bad tree entry.",
        );
      const entry = e as Record<string, unknown>;
      return {
        path: String(entry.path),
        mode: String(entry.mode),
        type: entry.type as TreeEntry["type"],
        sha: String(entry.sha),
        size: typeof entry.size === "number" ? entry.size : null,
      };
    });
  }

  async function user(signal?: AbortSignal): Promise<GithubUser> {
    const res = await get(userUrl(bases), JSON_ACCEPT, "api", null, signal);
    const body = await readJson(res);
    const login = (body as { login?: unknown } | null)?.login;
    if (typeof login !== "string" || login === "")
      throw new GithubError("unexpected", "GitHub returned no user.", {
        authenticated,
      });
    return { login };
  }

  /** A blob request that fails for any reason but auth, rate limit or network is a failed download of that path. */
  const blobFailure = (error: unknown, path: string): unknown => {
    if (
      contents === "blobs" &&
      error instanceof GithubError &&
      error.host === "api" &&
      ["not-found", "refused", "no-such-ref", "empty", "unexpected"].includes(
        error.kind,
      )
    )
      return new GithubError("download", `HTTP ${error.status}`, {
        host: "api",
        status: error.status,
        path,
        authenticated,
      });
    return error;
  };

  async function fetchOne(
    r: RepoRef,
    sha: string,
    file: PlannedFile,
    signal: AbortSignal,
  ): Promise<DownloadedFile> {
    const blobs = contents === "blobs";
    const host = blobs ? "api" : "raw";
    if (blobs && file.sha === undefined)
      throw new GithubError("unexpected", `${file.path} has no blob SHA.`, {
        host,
        path: file.path,
        authenticated,
      });
    const url = blobs
      ? blobUrl(r, file.sha ?? "", bases)
      : rawUrl(r, sha, file.path, bases);
    for (let attempt = 0; ; attempt += 1) {
      try {
        const res = await get(
          url,
          blobs ? "application/vnd.github.raw+json" : "*/*",
          host,
          file.path,
          signal,
        );
        const incomplete = () =>
          new GithubError("incomplete", `${file.path} is incomplete.`, {
            host,
            path: file.path,
            authenticated,
          });
        // no content-length check: a cross-origin response hides content-encoding, so the header may count encoded bytes; only the decoded size is checked
        const bytes = await res.arrayBuffer();
        if (bytes.byteLength !== file.size) throw incomplete();
        return { path: file.path, bytes };
      } catch (raw) {
        const error = blobFailure(raw, file.path);
        const retryable =
          error instanceof GithubError &&
          (error.kind === "network" ||
            (error.kind === "download" && (error.status ?? 0) >= 500));
        if (!retryable || attempt >= 1) throw error;
        await sleep(retryDelayMs);
      }
    }
  }

  async function download(
    r: RepoRef,
    sha: string,
    files: readonly PlannedFile[],
    opts: DownloadOptions = {},
  ): Promise<DownloadedFile[]> {
    const inner = new AbortController();
    const outer = opts.signal;
    const onAbort = () => inner.abort();
    if (outer?.aborted === true) inner.abort();
    outer?.addEventListener("abort", onAbort);
    const results: DownloadedFile[] = new Array(files.length);
    let next = 0;
    let done = 0;
    const state: { failure: GithubError | null } = { failure: null };
    const record = (e: GithubError): void => {
      if (state.failure === null || state.failure.kind === "aborted")
        state.failure = e;
    };
    const worker = async (): Promise<void> => {
      while (state.failure === null && next < files.length) {
        const index = next;
        next += 1;
        const file = files[index];
        if (file === undefined) return;
        try {
          if (inner.signal.aborted)
            throw new GithubError("aborted", "Cancelled.", {
              host: contents === "blobs" ? "api" : "raw",
              authenticated,
            });
          results[index] = await fetchOne(r, sha, file, inner.signal);
          done += 1;
          opts.onProgress?.(done, files.length);
        } catch (error) {
          const e =
            error instanceof GithubError
              ? error
              : new GithubError("unexpected", "Unexpected error.", {
                  host: contents === "blobs" ? "api" : "raw",
                  authenticated,
                });
          // The first real failure wins over the aborts it causes.
          record(e);
          inner.abort();
        }
      }
    };
    try {
      await Promise.all(
        Array.from({ length: Math.min(concurrency, files.length) }, worker),
      );
    } finally {
      outer?.removeEventListener("abort", onAbort);
    }
    if (state.failure !== null) throw state.failure;
    return results;
  }

  return {
    async repository(r, signal) {
      const res = await get(
        repoUrl(r, bases),
        JSON_ACCEPT,
        "api",
        null,
        signal,
      );
      const name = (
        (await readJson(res)) as { default_branch?: unknown } | null
      )?.default_branch;
      if (typeof name !== "string" || name === "")
        throw new GithubError(
          "unexpected",
          "GitHub returned no default branch.",
          {
            authenticated,
          },
        );
      return { defaultBranch: name };
    },
    async branchHead(r, branch, signal) {
      let res: Response;
      try {
        res = await get(
          branchRefUrl(r, branch, bases),
          JSON_ACCEPT,
          "api",
          null,
          signal,
        );
      } catch (error) {
        if (error instanceof GithubError && error.kind === "not-found")
          return null;
        throw error;
      }
      return shaOf(
        ((await readJson(res)) as { object?: unknown } | null)?.object,
        "branch",
      );
    },
    async branchesWithPrefix(r, prefix, signal) {
      const res = await get(
        matchingBranchesUrl(r, prefix, bases),
        JSON_ACCEPT,
        "api",
        null,
        signal,
      );
      const body = await readJson(res);
      if (!Array.isArray(body))
        throw new GithubError("unexpected", "GitHub returned no branch list.", {
          authenticated,
        });
      return body
        .map((e: unknown) => (e as { ref?: unknown } | null)?.ref)
        .filter((ref): ref is string => typeof ref === "string")
        .map((ref) => ref.replace(/^refs\/heads\//, ""));
    },
    async commitTree(r, commit, signal) {
      const res = await get(
        gitCommitUrl(r, commit, bases),
        JSON_ACCEPT,
        "api",
        null,
        signal,
      );
      return shaOf(
        ((await readJson(res)) as { tree?: unknown } | null)?.tree,
        "tree",
      );
    },
    async tagExists(r, tag, signal) {
      try {
        await get(tagRefUrl(r, tag, bases), JSON_ACCEPT, "api", null, signal);
        return true;
      } catch (error) {
        if (error instanceof GithubError && error.kind === "not-found")
          return false;
        throw error;
      }
    },
    async createBlob(r, bytes, signal) {
      return shaOf(
        await send(
          "POST",
          gitBlobsUrl(r, bases),
          { content: base64(bytes), encoding: "base64" },
          "blob",
          signal,
        ),
        "blob",
      );
    },
    async createTree(r, baseTree, entries, signal) {
      return shaOf(
        await send(
          "POST",
          gitTreesUrl(r, bases),
          {
            base_tree: baseTree,
            tree: entries.map((e) => ({
              path: e.path,
              mode: e.mode,
              type: e.type,
              sha: e.sha,
            })),
          },
          "tree",
          signal,
        ),
        "tree",
      );
    },
    async createCommit(r, c, signal) {
      const body = await send(
        "POST",
        gitCommitsUrl(r, bases),
        { message: c.message, tree: c.tree, parents: c.parents },
        "commit",
        signal,
      );
      const html = (body as { html_url?: unknown } | null)?.html_url;
      return {
        sha: shaOf(body, "commit"),
        htmlUrl: typeof html === "string" ? html : null,
      };
    },
    async updateBranch(r, branch, sha, signal) {
      try {
        await send(
          "PATCH",
          updateBranchUrl(r, branch, bases),
          { sha, force: false },
          "update-ref",
          signal,
        );
        return "updated";
      } catch (error) {
        if (error instanceof GithubError && error.kind === "not-fast-forward")
          return "not-fast-forward";
        throw error;
      }
    },
    async createBranch(r, branch, sha, signal) {
      try {
        await send(
          "POST",
          refsUrl(r, bases),
          { ref: `refs/heads/${branch}`, sha },
          "create-ref",
          signal,
        );
        return "created";
      } catch (error) {
        if (error instanceof GithubError && error.kind === "ref-exists")
          return "exists";
        throw error;
      }
    },
    async createRepository(r, signal) {
      const body = await send(
        "POST",
        r.org ? orgReposUrl(r.owner, bases) : userReposUrl(bases),
        { name: r.name, private: r.private, auto_init: true },
        "create-repo",
        signal,
      );
      const b = body as {
        name?: unknown;
        full_name?: unknown;
        default_branch?: unknown;
        private?: unknown;
        owner?: { login?: unknown } | null;
      } | null;
      const login = b?.owner?.login;
      if (
        typeof b?.full_name !== "string" ||
        !/^[^/]+\/[^/]+$/.test(b.full_name) ||
        typeof b.default_branch !== "string" ||
        b.default_branch === "" ||
        typeof login !== "string" ||
        login === ""
      )
        throw new GithubError("unexpected", "GitHub returned no repository.", {
          authenticated,
        });
      return {
        owner: login,
        name: b.full_name.split("/")[1] ?? r.name,
        fullName: b.full_name,
        defaultBranch: b.default_branch,
        private: typeof b.private === "boolean" ? b.private : r.private,
      };
    },
    async readBlob(r, sha, signal) {
      const res = await get(
        blobUrl(r, sha, bases),
        "application/vnd.github.raw+json",
        "api",
        null,
        signal,
      );
      return res.arrayBuffer();
    },
    resolveRef,
    listTree,
    async list(input, signal) {
      const sha = await resolveRef(input.repo, input.ref, signal);
      const entries = await listTree(input.repo, sha, signal);
      return { repo: input.repo, ref: input.ref, sha, entries };
    },
    download,
    user,
    authenticated,
  };
}
