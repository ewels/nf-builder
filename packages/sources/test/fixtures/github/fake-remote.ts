// An in-memory GitHub git data API for unit and end-to-end tests (F-408 to F-411). Blob SHAs are real git SHA-1s; tree and commit SHAs
// are SHA-1s of canonical JSON, which is all the client needs (it never recomputes them). Trees are kept flat: path -> {mode, sha}.
import { createHash } from "node:crypto";

export interface FakeFile {
  readonly text?: string;
  readonly bytes?: Uint8Array;
  readonly mode?: "100644" | "100755";
}

export interface FakeRequest {
  readonly method: string;
  readonly path: string;
  readonly headers?: Readonly<Record<string, string | undefined>>;
  readonly body?: unknown;
}

export interface FakeReply {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: unknown | Uint8Array;
}

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  /** Whether an Authorization header came with the request; its value is never kept. */
  readonly authorization: boolean;
}

export interface FakeRemote {
  readonly requests: RecordedRequest[];
  readonly initialCommit: string;
  handle(req: FakeRequest): FakeReply;
  /** Adds a commit (a file named after the commit) on the branch, so the branch is no longer where a project was imported. */
  moveBranch(branch: string): string;
  addBranch(branch: string, commit?: string): void;
  /** A tag at the initial commit. */
  addTag(tag: string): void;
  headOf(branch: string): string | null;
  branches(): string[];
  treeOf(commit: string): Map<string, { mode: string; sha: string }>;
  parentsOf(commit: string): readonly string[];
  messageOf(commit: string): string;
  blobBytes(sha: string): Uint8Array | null;
  blobText(sha: string): string | null;
  /** Greatest number of requests being served at once through `fetchFor`. */
  readonly maxConcurrent: () => number;
  /** A `FetchLike` (url, init) -> Response over `handle`; each request yields once, so overlapping calls are detected. */
  fetchFor(): (url: string, init: RequestInit) => Promise<Response>;
}

const sha1 = (data: Uint8Array | string): string =>
  createHash("sha1").update(data).digest("hex");

export const blobSha = (bytes: Uint8Array): string =>
  createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");

const bytesOf = (f: FakeFile): Uint8Array =>
  f.bytes ?? new TextEncoder().encode(f.text ?? "");

export function createFakeRemote(init: {
  readonly repo: string;
  readonly files: Readonly<Record<string, FakeFile>>;
  readonly defaultBranch?: string;
  readonly branches?: readonly string[];
}): FakeRemote {
  const defaultBranch = init.defaultBranch ?? "main";
  const blobs = new Map<string, Uint8Array>();
  const trees = new Map<string, Map<string, { mode: string; sha: string }>>();
  const commits = new Map<
    string,
    { tree: string; parents: string[]; message: string }
  >();
  const refs = new Map<string, string>();
  const tags = new Set<string>();
  const requests: RecordedRequest[] = [];
  let counter = 0;
  let active = 0;
  let maxActive = 0;

  const putBlob = (bytes: Uint8Array): string => {
    const sha = blobSha(bytes);
    blobs.set(sha, bytes);
    return sha;
  };
  const putTree = (
    entries: Map<string, { mode: string; sha: string }>,
  ): string => {
    const sha = sha1(JSON.stringify([...entries].sort()));
    trees.set(sha, entries);
    return sha;
  };
  const putCommit = (tree: string, parents: string[], message: string) => {
    counter += 1;
    const sha = sha1(JSON.stringify({ tree, parents, message, counter }));
    commits.set(sha, { tree, parents, message });
    return sha;
  };

  const first = new Map<string, { mode: string; sha: string }>();
  for (const [path, f] of Object.entries(init.files))
    first.set(path, { mode: f.mode ?? "100644", sha: putBlob(bytesOf(f)) });
  const initialCommit = putCommit(putTree(first), [], "Initial commit");
  refs.set(defaultBranch, initialCommit);
  for (const b of init.branches ?? []) refs.set(b, initialCommit);

  const reply = (
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ): FakeReply => ({ status, headers, body });
  const notFound = reply(404, { message: "Not Found" });
  const decode = (s: string) => s.split("/").map(decodeURIComponent).join("/");

  const isAncestor = (ancestor: string, of: string): boolean => {
    const seen = new Set<string>();
    const stack = [of];
    while (stack.length > 0) {
      const c = stack.pop() as string;
      if (c === ancestor) return true;
      if (seen.has(c)) continue;
      seen.add(c);
      stack.push(...(commits.get(c)?.parents ?? []));
    }
    return false;
  };

  function handle(req: FakeRequest): FakeReply {
    const body = req.body as Record<string, unknown> | undefined;
    const authorization = req.headers?.authorization !== undefined;
    requests.push({
      method: req.method,
      path: req.path,
      body: req.body ?? null,
      authorization,
    });
    const prefix = `/repos/${init.repo}`;
    if (!req.path.startsWith(prefix)) return notFound;
    const rest = req.path.slice(prefix.length).split("?")[0] as string;
    const m = req.method;
    if (m === "GET" && rest === "")
      return reply(200, { default_branch: defaultBranch });
    let g = /^\/git\/ref\/heads\/(.+)$/.exec(rest);
    if (m === "GET" && g) {
      const head = refs.get(decode(g[1] as string));
      return head === undefined
        ? notFound
        : reply(200, { object: { sha: head, type: "commit" } });
    }
    g = /^\/git\/ref\/tags\/(.+)$/.exec(rest);
    if (m === "GET" && g)
      return tags.has(decode(g[1] as string))
        ? reply(200, { object: { sha: initialCommit, type: "commit" } })
        : notFound;
    g = /^\/git\/matching-refs\/heads\/(.*)$/.exec(rest);
    if (m === "GET" && g) {
      const p = decode(g[1] as string);
      return reply(
        200,
        [...refs]
          .filter(([b]) => b.startsWith(p))
          .map(([b, sha]) => ({
            ref: `refs/heads/${b}`,
            object: { sha },
          })),
      );
    }
    g = /^\/git\/commits\/([0-9a-f]{40})$/.exec(rest);
    if (m === "GET" && g) {
      const c = commits.get(g[1] as string);
      return c === undefined
        ? notFound
        : reply(200, {
            sha: g[1],
            tree: { sha: c.tree },
            parents: c.parents.map((sha) => ({ sha })),
            message: c.message,
          });
    }
    g = /^\/git\/blobs\/([0-9a-f]{40})$/.exec(rest);
    if (m === "GET" && g) {
      const bytes = blobs.get(g[1] as string);
      return bytes === undefined ? notFound : reply(200, bytes);
    }
    if (m === "POST" && rest === "/git/blobs") {
      const content = String(body?.content ?? "");
      const bytes =
        body?.encoding === "base64"
          ? new Uint8Array(Buffer.from(content, "base64"))
          : new TextEncoder().encode(content);
      return reply(201, { sha: putBlob(bytes) });
    }
    if (m === "POST" && rest === "/git/trees") {
      const baseTree = trees.get(String(body?.base_tree));
      if (baseTree === undefined)
        return reply(422, { message: "base_tree not found" });
      const entries = new Map(baseTree);
      for (const e of (body?.tree ?? []) as {
        path: string;
        mode: string;
        sha: string | null;
      }[]) {
        if (e.sha === null) {
          if (!entries.delete(e.path))
            return reply(422, { message: `${e.path} does not exist` });
        } else if (!blobs.has(e.sha))
          return reply(422, { message: `blob ${e.sha} not found` });
        else entries.set(e.path, { mode: e.mode, sha: e.sha });
      }
      return reply(201, { sha: putTree(entries) });
    }
    if (m === "POST" && rest === "/git/commits") {
      const parents = (body?.parents ?? []) as string[];
      const tree = String(body?.tree);
      if (!trees.has(tree) || !parents.every((p) => commits.has(p)))
        return reply(422, { message: "Invalid tree or parent" });
      const sha = putCommit(tree, parents, String(body?.message ?? ""));
      return reply(201, {
        sha,
        html_url: `https://github.com/${init.repo}/commit/${sha}`,
      });
    }
    if (m === "POST" && rest === "/git/refs") {
      const ref = String(body?.ref);
      const sha = String(body?.sha);
      const name = ref.replace(/^refs\/heads\//, "");
      if (refs.has(name))
        return reply(422, { message: "Reference already exists" });
      if (!commits.has(sha))
        return reply(422, { message: "Object does not exist" });
      refs.set(name, sha);
      return reply(201, { ref, object: { sha } });
    }
    g = /^\/git\/refs\/heads\/(.+)$/.exec(rest);
    if (m === "PATCH" && g) {
      const name = decode(g[1] as string);
      const current = refs.get(name);
      const sha = String(body?.sha);
      if (current === undefined) return notFound;
      if (!commits.has(sha))
        return reply(422, { message: "Object does not exist" });
      if (body?.force !== true && !isAncestor(current, sha))
        return reply(422, { message: "Update is not a fast forward" });
      refs.set(name, sha);
      return reply(200, { ref: `refs/heads/${name}`, object: { sha } });
    }
    return notFound;
  }

  const textOf = (bytes: Uint8Array | undefined): string | null =>
    bytes === undefined ? null : new TextDecoder().decode(bytes);

  return {
    requests,
    initialCommit,
    handle,
    moveBranch(branch) {
      const head = refs.get(branch);
      if (head === undefined) throw new Error(`no branch ${branch}`);
      const c = commits.get(head) as { tree: string };
      const tree = new Map(
        trees.get(c.tree) as Map<string, { mode: string; sha: string }>,
      );
      counter += 1;
      tree.set(`moved-${counter}.txt`, {
        mode: "100644",
        sha: putBlob(new TextEncoder().encode(`${counter}`)),
      });
      const sha = putCommit(putTree(tree), [head], "Someone else's commit");
      refs.set(branch, sha);
      return sha;
    },
    addTag: (tag) => {
      tags.add(tag);
    },
    addBranch(branch, commit = initialCommit) {
      refs.set(branch, commit);
    },
    headOf: (branch) => refs.get(branch) ?? null,
    branches: () => [...refs.keys()],
    treeOf: (commit) =>
      new Map(trees.get(commits.get(commit)?.tree ?? "") ?? new Map()),
    parentsOf: (commit) => commits.get(commit)?.parents ?? [],
    messageOf: (commit) => commits.get(commit)?.message ?? "",
    blobBytes: (sha) => blobs.get(sha) ?? null,
    blobText: (sha) => textOf(blobs.get(sha)),
    maxConcurrent: () => maxActive,
    fetchFor() {
      return async (url, initArg) => {
        const u = new URL(url);
        const headers: Record<string, string> = {};
        const h = (initArg.headers ?? {}) as Record<string, string>;
        for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = v;
        active += 1;
        maxActive = Math.max(maxActive, active);
        try {
          await new Promise((r) => setTimeout(r, 0));
          const out = handle({
            method: initArg.method ?? "GET",
            path: u.pathname + u.search,
            headers,
            body:
              typeof initArg.body === "string"
                ? JSON.parse(initArg.body)
                : undefined,
          });
          return out.body instanceof Uint8Array
            ? new Response(out.body as Uint8Array<ArrayBuffer>, {
                status: out.status,
                headers: out.headers,
              })
            : new Response(JSON.stringify(out.body), {
                status: out.status,
                headers: { "content-type": "application/json", ...out.headers },
              });
        } finally {
          active -= 1;
        }
      };
    },
  };
}
