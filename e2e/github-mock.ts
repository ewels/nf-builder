// A mocked GitHub for the F-401 end-to-end tests: both hosts the importer calls are answered from memory, so the tests need no
// network. Every URL the importer asks for is logged, and one it shouldn't ask for is recorded as unexpected.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, Route } from "@playwright/test";
import {
  createFakeRemote,
  type FakeRemote,
} from "../packages/sources/test/fixtures/github/fake-remote.ts";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { corpusDir, pinnedSha } from "./zips.ts";

const EXPOSED =
  "ETag, Link, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Used, X-RateLimit-Resource";
/** What GitHub's API sends for cross-origin reads. */
export const API_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": EXPOSED,
};
export const RAW_HEADERS = { "access-control-allow-origin": "*" };

export interface MockRepo {
  /** `owner/name`. */
  readonly repo: string;
  /** Branch, tag or `HEAD` to commit SHA. */
  readonly refs: Record<string, string>;
  readonly sha: string;
  /** The trees API body. */
  readonly tree: unknown;
  /** A file's bytes, or null for a 404. */
  raw(path: string): Buffer | null;
  /** A private repository answers 404 to requests without a valid token and to every raw request (F-402). */
  readonly private?: boolean;
  /** A blob's bytes by git blob SHA, or null (F-402). */
  blob?(sha: string): Buffer | null;
  /** The git data API behind the repository, for reading branches and pushing (F-408, F-409): its requests are answered by the fake. */
  readonly remote?: FakeRemote;
}

export interface GithubLog {
  /** API requests as path and query. */
  readonly api: string[];
  /** Raw requests as the decoded path inside the repository. */
  readonly raw: string[];
  readonly unexpected: string[];
  /** The Authorization header of each API request that had one (F-402). */
  readonly authorized: string[];
  /** Raw requests that carried an Authorization header: always 0 for a correct client (S4, F-402). */
  rawWithAuthorization: number;
  /** Requests that change something (every method but GET), as method, path and parsed body (F-409). */
  readonly writes: { method: string; path: string; body: unknown }[];
  /** Repositories created through `POST /user/repos` or `POST /orgs/{org}/repos`, with the fake remote behind each (F-413). */
  readonly created: { repo: string; remote: FakeRemote; private: boolean }[];
}

export interface Reply {
  readonly status: number;
  readonly headers?: Record<string, string>;
  readonly body?: string | Buffer;
  /** Fails the request as a network error does (F-409). */
  readonly abort?: boolean;
}

export interface Overrides {
  /** Replaces an API answer: return undefined to answer as usual. */
  api?(pathAndQuery: string, method?: string): Reply | undefined;
  /** May wait (return a promise) to hold a download open. */
  raw?(path: string): Reply | undefined | Promise<Reply | undefined>;
}

export interface MockOptions {
  /** Token to login: the tokens `/user` and private repositories accept. Read on every request, so a test can revoke one. */
  readonly tokens?: Record<string, string>;
  /** Organisation to the logins allowed to create repositories in it; any other organisation answers 404 (F-413). */
  readonly orgs?: Readonly<Record<string, readonly string[]>>;
}

/** The git blob SHA-1 of some bytes. */
export const blobSha = (bytes: Buffer | Uint8Array): string =>
  createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");

const sha1 = (text: string): string =>
  createHash("sha1").update(text).digest("hex");

export function repoFromFiles(
  repo: string,
  sha: string,
  files: { path: string; bytes: Buffer; mode?: string }[],
): MockRepo {
  const entries: Record<string, unknown>[] = [];
  const dirs = new Set<string>();
  for (const f of files) {
    const parts = f.path.split("/");
    for (let i = 1; i < parts.length; i += 1)
      dirs.add(parts.slice(0, i).join("/"));
  }
  for (const d of dirs)
    entries.push({ path: d, mode: "040000", type: "tree", sha: sha1(d) });
  for (const f of files)
    entries.push({
      path: f.path,
      mode: f.mode ?? "100644",
      type: "blob",
      sha: blobSha(f.bytes),
      size: f.bytes.length,
    });
  entries.sort((a, b) => ((a.path as string) < (b.path as string) ? -1 : 1));
  const byPath = new Map(files.map((f) => [f.path, f.bytes]));
  const bySha = new Map(files.map((f) => [blobSha(f.bytes), f.bytes]));
  return {
    repo,
    refs: { HEAD: sha },
    sha,
    tree: { sha, truncated: false, tree: entries },
    raw: (path) => byPath.get(path) ?? null,
    blob: (id) => bySha.get(id) ?? null,
  };
}

/** nf-core/fetchngs at 1.13.0: the tree from git (a fixture) and the bytes from the corpus cache. */
export function fetchngsRepo(): MockRepo {
  const dir = corpusDir("fetchngs");
  const tree = JSON.parse(
    readFileSync(
      join(
        REPO_ROOT,
        "packages/sources/test/fixtures/github/nf-core-fetchngs-955c892.tree.json",
      ),
      "utf8",
    ),
  ) as { sha: string };
  return {
    repo: "nf-core/fetchngs",
    refs: { "1.13.0": tree.sha, HEAD: tree.sha },
    sha: tree.sha,
    tree,
    blob(id) {
      const hit = (
        tree as unknown as { tree: { path: string; sha: string }[] }
      ).tree.find((e) => e.sha === id);
      return hit ? this.raw(hit.path) : null;
    },
    raw(path) {
      try {
        return readFileSync(join(dir, path));
      } catch {
        return null;
      }
    },
  };
}

/**
 * A pinned corpus pipeline as a repository (F-405): the tree is made from the checkout's files, as the GitHub tree is
 * made from the repository's, with no `.git` and no tree fixture. `ref` names the pinned commit.
 */
export function corpusRepo(id: string, repo: string, ref: string): MockRepo {
  const dir = corpusDir(id);
  const files: { path: string; bytes: Buffer }[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.name === ".git") continue;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile())
        files.push({ path, bytes: readFileSync(join(dir, path)) });
    }
  };
  walk("");
  const made = repoFromFiles(repo, pinnedSha(id), files);
  return { ...made, refs: { ...made.refs, [ref]: made.sha } };
}

const read = (...parts: string[]): Buffer =>
  readFileSync(join(REPO_ROOT, ...parts));

/**
 * A small repository built from committed files plus generated bytes, so no new Nextflow is written (AGENTS.md): the s1 oracle
 * case (a typed module and a legacy entry workflow), the malformed fixture, a PNG, a file under `work/` and a file that
 * isn't UTF-8.
 */
export function reportRepo(): MockRepo {
  const s1 = "tools/oracle/cases/s1-legacy-calls-typed-module";
  return repoFromFiles("ewels/report-demo", "a".repeat(40), [
    { path: "main.nf", bytes: read(s1, "main.nf") },
    {
      path: "modules/local/typed_count/main.nf",
      bytes: read(s1, "modules/local/typed_count/main.nf"),
    },
    { path: "data/s1.txt", bytes: read(s1, "data/s1.txt") },
    {
      path: "bad.nf",
      bytes: read("tools/corpus/fixtures/bad-declaration.nf"),
    },
    {
      path: "assets/logo.png",
      bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    },
    { path: "work/stale.txt", bytes: Buffer.from("stale\n") },
    { path: "notes.txt", bytes: Buffer.from([0x63, 0xe9, 0x0a]) },
  ]);
}

/** The generated PNG of the pipeline repository: the signature and some bytes that aren't UTF-8 (F-414). */
export const LOGO_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80, 0x01,
  0x02,
]);

/** Every file under a committed directory, as repository files with their bytes. */
function filesUnder(dir: string): { path: string; bytes: Buffer }[] {
  const out: { path: string; bytes: Buffer }[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else out.push({ path, bytes: readFileSync(join(dir, path)) });
    }
  };
  walk("");
  return out;
}

/** The typed pipeline (oracle case f414-pipeline-repo) plus `assets/logo.png`, at `sha` (F-414). */
export function pipelineRepo(
  repo = "example/greetings",
  sha = "b".repeat(40),
): MockRepo {
  const made = repoFromFiles(repo, sha, [
    ...filesUnder(join(REPO_ROOT, "tools/oracle/cases/f414-pipeline-repo")),
    { path: "assets/logo.png", bytes: LOGO_PNG },
  ]);
  return { ...made, refs: { ...made.refs, "v1.0": sha, main: sha } };
}

/** A pipeline that isn't typed: no `nextflow.enable.types` in main.nf (F-414). */
export function legacyPipelineRepo(
  repo = "example/legacy",
  sha = "c".repeat(40),
): MockRepo {
  const text = (value: string) => Buffer.from(value);
  return repoFromFiles(repo, sha, [
    {
      path: "main.nf",
      bytes: text(
        "include { SAY } from './modules/say.nf'\n\nworkflow {\n    SAY(channel.of('hi'))\n}\n",
      ),
    },
    {
      path: "nextflow.config",
      bytes: text("params.outdir = 'results'\n"),
    },
    {
      path: "modules/say.nf",
      bytes: text(
        'process SAY {\n    input:\n    val x\n\n    output:\n    stdout\n\n    script:\n    "echo $x"\n}\n',
      ),
    },
    { path: "README.md", bytes: text("# legacy\n") },
  ]);
}

const fulfil = (
  route: Route,
  reply: Reply,
  base: Record<string, string>,
): Promise<void> =>
  route.fulfill({
    status: reply.status,
    headers: { ...base, ...reply.headers },
    body: reply.body ?? "",
  });

const json = (status: number, body: unknown): Reply => ({
  status,
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify(body),
});

/** Answers api.github.com and raw.githubusercontent.com from `repos`; the log says what was asked for. */
export async function mockGithub(
  page: Page,
  repos: readonly MockRepo[],
  overrides: Overrides = {},
  options: MockOptions = {},
): Promise<GithubLog> {
  const log: GithubLog = {
    api: [],
    raw: [],
    unexpected: [],
    authorized: [],
    rawWithAuthorization: 0,
    writes: [],
    created: [],
  };
  // the given repositories, then the ones created during the test: all answer branches, trees, blobs and writes alike (F-413)
  const known: MockRepo[] = [...repos];
  await page.route("https://api.github.com/**", async (route) => {
    const url = new URL(route.request().url());
    const key = `${url.pathname}${url.search}`;
    log.api.push(key);
    const auth = await route.request().headerValue("authorization");
    if (auth !== null) log.authorized.push(auth);
    const method = route.request().method();
    if (method !== "GET")
      log.writes.push({
        method,
        path: url.pathname,
        body: route.request().postDataJSON(),
      });
    const over = overrides.api?.(key, method);
    if (over?.abort === true) return route.abort("failed");
    if (over) return fulfil(route, over, API_HEADERS);
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    const login = token === null ? undefined : options.tokens?.[token];
    // a token GitHub doesn't know is refused on any request
    if (auth !== null && login === undefined)
      return fulfil(
        route,
        json(401, { message: "Bad credentials" }),
        API_HEADERS,
      );
    if (url.pathname === "/user")
      return login === undefined
        ? fulfil(route, json(401, { message: "Bad credentials" }), API_HEADERS)
        : fulfil(route, json(200, { login }), API_HEADERS);
    // creating a repository (F-413): GitHub's starting commit holds a README.md, as `auto_init: true` makes
    const creating =
      method === "POST"
        ? /^\/(?:user|orgs\/([^/]+))\/repos$/.exec(url.pathname)
        : null;
    if (creating) {
      if (login === undefined)
        return fulfil(
          route,
          json(401, { message: "Requires authentication" }),
          API_HEADERS,
        );
      const org = creating[1];
      if (org !== undefined && options.orgs?.[org]?.includes(login) !== true)
        return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
      const body = (route.request().postDataJSON() ?? {}) as {
        name?: string;
        private?: boolean;
        auto_init?: boolean;
      };
      if (body.auto_init !== true) log.unexpected.push(`${method} ${key}`);
      const name = body.name ?? "";
      const holder = org ?? login;
      const slug = `${holder}/${name}`;
      const isPrivate = body.private === true;
      if (known.some((r) => r.repo.toLowerCase() === slug.toLowerCase()))
        return fulfil(
          route,
          json(422, {
            message: "Repository creation failed.",
            errors: [
              {
                resource: "Repository",
                code: "custom",
                field: "name",
                message: "name already exists on this account",
              },
            ],
          }),
          API_HEADERS,
        );
      const files = { "README.md": { text: `# ${name}\n` } };
      const remote = createFakeRemote({ repo: slug, files });
      const made = repoFromFiles(slug, remote.initialCommit, [
        { path: "README.md", bytes: Buffer.from(files["README.md"].text) },
      ]);
      known.push({
        ...made,
        refs: { ...made.refs, main: made.sha },
        blob: (sha) => {
          const bytes = remote.blobBytes(sha);
          return bytes === null ? null : Buffer.from(bytes);
        },
        private: isPrivate,
        remote,
      });
      log.created.push({
        repo: slug,
        remote,
        private: isPrivate,
      });
      return fulfil(
        route,
        json(201, {
          name,
          full_name: slug,
          private: isPrivate,
          default_branch: "main",
          owner: { login: holder },
          html_url: `https://github.com/${slug}`,
        }),
        API_HEADERS,
      );
    }
    // a repository with a fake remote answers branches, commits and every write itself (F-408, F-409)
    const target = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(url.pathname);
    const owner = known.find((r) => r.repo === target?.[1]);
    const rest = target?.[2] ?? "";
    if (
      owner?.remote !== undefined &&
      (method !== "GET" ||
        rest === "" ||
        /^\/git\/(ref|matching-refs|commits)\//.test(rest))
    ) {
      if (owner.private === true && login === undefined)
        return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
      if (method !== "GET" && login === undefined)
        return fulfil(
          route,
          json(401, { message: "Requires authentication" }),
          API_HEADERS,
        );
      const answer = owner.remote.handle({
        method,
        path: `${url.pathname}${url.search}`,
        headers: { authorization: auth ?? undefined },
        body: route.request().postDataJSON() ?? undefined,
      });
      return fulfil(
        route,
        answer.body instanceof Uint8Array
          ? {
              status: answer.status,
              headers: answer.headers,
              body: Buffer.from(answer.body),
            }
          : {
              status: answer.status,
              headers: {
                "content-type": "application/json; charset=utf-8",
                ...answer.headers,
              },
              body: JSON.stringify(answer.body),
            },
        API_HEADERS,
      );
    }
    const m =
      /^\/repos\/([^/]+\/[^/]+)\/(commits|git\/trees|git\/blobs)\/(.+)$/.exec(
        url.pathname,
      );
    const repo = known.find((r) => r.repo === m?.[1]);
    if (!m || !repo) {
      log.unexpected.push(key);
      return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
    }
    // like GitHub, a private repository doesn't exist for a caller without access
    if (repo.private === true && login === undefined)
      return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
    const id = decodeURIComponent(m[3] ?? "");
    if (m[2] === "git/blobs") {
      const accept = await route.request().headerValue("accept");
      const bytes = repo.blob?.(id) ?? null;
      if (accept !== "application/vnd.github.raw+json" || bytes === null) {
        log.unexpected.push(key);
        return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
      }
      return fulfil(
        route,
        {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
          body: bytes,
        },
        API_HEADERS,
      );
    }
    if (m[2] === "commits") {
      const sha = repo.refs[id];
      return sha
        ? fulfil(route, { status: 200, body: sha }, API_HEADERS)
        : fulfil(route, json(422, { message: "No commit found" }), API_HEADERS);
    }
    // the git data client asks for a commit's tree by the tree's own SHA, which the fake remote knows (F-413)
    const ownTree =
      repo.remote === undefined
        ? undefined
        : (
            repo.remote.handle({
              method: "GET",
              path: `/repos/${repo.repo}/git/commits/${repo.sha}`,
            }).body as { tree?: { sha?: string } }
          ).tree?.sha;
    if ((id !== repo.sha && id !== ownTree) || url.search !== "?recursive=1") {
      log.unexpected.push(key);
      return fulfil(route, json(404, { message: "Not Found" }), API_HEADERS);
    }
    return fulfil(route, json(200, repo.tree), API_HEADERS);
  });
  await page.route("https://raw.githubusercontent.com/**", async (route) => {
    const url = new URL(route.request().url());
    const [owner, name, sha, ...rest] = url.pathname.split("/").slice(1);
    const path = rest.map(decodeURIComponent).join("/");
    log.raw.push(path);
    if ((await route.request().headerValue("authorization")) !== null)
      log.rawWithAuthorization += 1;
    const over = await overrides.raw?.(path);
    if (over) return fulfil(route, over, RAW_HEADERS);
    const repo = known.find((r) => r.repo === `${owner}/${name}`);
    const bytes =
      repo && repo.private !== true && sha === repo.sha ? repo.raw(path) : null;
    if (bytes === null || bytes === undefined) {
      log.unexpected.push(url.pathname);
      return fulfil(
        route,
        { status: 404, body: "404: Not Found" },
        RAW_HEADERS,
      );
    }
    // like the real host: gzip hidden by CORS, so content-length counts fewer bytes than the body and no content-encoding shows
    const headers: Record<string, string> =
      bytes.length > 1 ? { "content-length": String(bytes.length - 1) } : {};
    return fulfil(route, { status: 200, headers, body: bytes }, RAW_HEADERS);
  });
  return log;
}
