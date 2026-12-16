import { describe, expect, it } from "vitest";
import {
  createGithubClient,
  type FetchLike,
  treeCandidates,
} from "../../src/github/client";
import { GithubError } from "../../src/github/errors";

// The responses are synthesised from the GitHub REST documentation: the sandbox can't call the API for other repositories.
const repo = { owner: "nf-core", name: "fetchngs" };
const SHA = "955c892d80927cee633765e6e390f9cc6b7235c9";

interface Call {
  url: string;
  init: RequestInit;
}

function fake(
  respond: (url: string, call: number) => Response | Promise<Response>,
): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return respond(url, calls.length);
    },
  };
}

const tree = (over: object = {}) =>
  Response.json({
    sha: SHA,
    truncated: false,
    tree: [
      { path: "bin", mode: "040000", type: "tree", sha: "t" },
      { path: "bin/x.py", mode: "100755", type: "blob", sha: "b", size: 3 },
      { path: "link", mode: "120000", type: "blob", sha: "l", size: 4 },
      { path: "mod", mode: "160000", type: "commit", sha: "c" },
    ],
    ...over,
  });

const kindOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GithubError);
    return e as GithubError;
  }
  throw new Error("did not reject");
};

describe("GitHub client", () => {
  it("F-401 step 2 ADR-0009 IO-10: list makes exactly two API requests: commits/<encoded ref> with Accept vnd.github.sha, then git/trees/<sha>?recursive=1; no other request headers, credentials omitted", async () => {
    const f = fake((url) =>
      url.includes("/commits/") ? new Response(SHA) : tree(),
    );
    const listing = await createGithubClient({ fetch: f.fetch }).list({
      repo,
      ref: "1.13.0",
    });
    expect(listing.sha).toBe(SHA);
    expect(f.calls.map((c) => c.url)).toEqual([
      "https://api.github.com/repos/nf-core/fetchngs/commits/1.13.0",
      `https://api.github.com/repos/nf-core/fetchngs/git/trees/${SHA}?recursive=1`,
    ]);
    expect(f.calls.map((c) => c.init)).toEqual([
      {
        headers: { Accept: "application/vnd.github.sha" },
        credentials: "omit",
      },
      {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
      },
    ]);
  });

  it("F-401 IO-10: an empty ref resolves HEAD; a slashed branch is encoded as %2F", async () => {
    const f = fake(() => new Response(SHA));
    const client = createGithubClient({ fetch: f.fetch });
    await client.resolveRef(repo, null);
    await client.resolveRef(repo, "feat/F-001");
    expect(f.calls.map((c) => c.url.split("/commits/")[1])).toEqual([
      "HEAD",
      "feat%2FF-001",
    ]);
  });

  it("F-401 ADR-0009: listTree maps blobs, symlinks and submodules to candidates and drops trees; truncated is a truncated error", async () => {
    const client = createGithubClient({ fetch: fake(() => tree()).fetch });
    const entries = await client.listTree(repo, SHA);
    expect(treeCandidates(entries)).toEqual([
      { path: "bin/x.py", size: 3, kind: "file", sha: "b" },
      { path: "link", size: 4, kind: "symlink", sha: "l" },
      { path: "mod", size: null, kind: "submodule" },
    ]);
    const truncated = createGithubClient({
      fetch: fake(() => tree({ truncated: true })).fetch,
    });
    expect((await kindOf(truncated.listTree(repo, SHA))).kind).toBe(
      "truncated",
    );
  });

  it("F-401 IO-14: a null or malformed tree entry is an unexpected error, not a TypeError", async () => {
    for (const bad of [null, 7, "x"]) {
      const client = createGithubClient({
        fetch: fake(() => tree({ tree: [bad] })).fetch,
      });
      expect((await kindOf(client.listTree(repo, SHA))).kind).toBe(
        "unexpected",
      );
    }
  });

  it("F-401 IO-14: 404, 422, 409, 403 or 429 with remaining 0 (resetAt from x-ratelimit-reset), 403 without it (retry-after), a TypeError and a non-SHA body map to their kinds", async () => {
    const status = (s: number, headers: Record<string, string> = {}) =>
      createGithubClient({
        fetch: fake(() => new Response("{}", { status: s, headers })).fetch,
      }).resolveRef(repo, null);
    expect((await kindOf(status(404))).kind).toBe("not-found");
    expect((await kindOf(status(422))).kind).toBe("no-such-ref");
    expect((await kindOf(status(409))).kind).toBe("empty");
    const limited = await kindOf(
      status(403, {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "1700000000",
      }),
    );
    expect([limited.kind, limited.resetAt]).toEqual([
      "rate-limited",
      1_700_000_000_000,
    ]);
    const limited429 = await kindOf(
      status(429, { "x-ratelimit-remaining": "0" }),
    );
    expect(limited429.kind).toBe("rate-limited");
    const refused = await kindOf(status(403, { "retry-after": "30" }));
    expect([refused.kind, refused.retryAfterSeconds]).toEqual(["refused", 30]);
    const offline = createGithubClient({
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect((await kindOf(offline.resolveRef(repo, null))).kind).toBe("network");
    const odd = createGithubClient({
      fetch: fake(() => new Response("<html>")).fetch,
    });
    expect((await kindOf(odd.resolveRef(repo, null))).kind).toBe("unexpected");
  });

  describe("download", () => {
    const files = Array.from({ length: 20 }, (_, i) => ({
      path: `f/${i}.txt`,
      size: 3,
    }));
    const body = () => new Response(new Uint8Array([1, 2, 3]));

    it("F-401 step 1 IO-14: download keeps at most 8 requests in flight and reports progress", async () => {
      let flying = 0;
      let peak = 0;
      const f = fake(async () => {
        flying += 1;
        peak = Math.max(peak, flying);
        await new Promise((r) => setTimeout(r, 2));
        flying -= 1;
        return body();
      });
      const progress: number[] = [];
      const out = await createGithubClient({ fetch: f.fetch }).download(
        repo,
        SHA,
        files,
        { onProgress: (done, total) => progress.push(done * 100 + total) },
      );
      expect(peak).toBe(8);
      expect(out.map((o) => o.path)).toEqual(files.map((x) => x.path));
      expect(out[0]?.bytes.byteLength).toBe(3);
      expect(progress.at(-1)).toBe(20 * 100 + 20);
      expect(f.calls).toHaveLength(20);
    });

    it("F-401 IO-14: retries once on a network error or 5xx and never on 4xx", async () => {
      const one = [{ path: "a.txt", size: 3 }];
      const slept: number[] = [];
      const opts = (fetch: FetchLike) => ({
        fetch,
        sleep: async (ms: number) => {
          slept.push(ms);
        },
      });
      const flaky = fake((_, n) =>
        n === 1 ? new Response("", { status: 503 }) : body(),
      );
      await createGithubClient(opts(flaky.fetch)).download(repo, SHA, one);
      expect(flaky.calls).toHaveLength(2);
      expect(slept).toEqual([1000]);
      const dead = fake(() => new Response("", { status: 500 }));
      const e = await kindOf(
        createGithubClient(opts(dead.fetch)).download(repo, SHA, one),
      );
      expect([e.kind, e.status, dead.calls.length]).toEqual([
        "download",
        500,
        2,
      ]);
      const missing = fake(() => new Response("", { status: 404 }));
      const m = await kindOf(
        createGithubClient(opts(missing.fetch)).download(repo, SHA, one),
      );
      expect([m.kind, m.path, missing.calls.length]).toEqual([
        "download",
        "a.txt",
        1,
      ]);
      const limited = fake(() => new Response("", { status: 429 }));
      expect(
        (
          await kindOf(
            createGithubClient(opts(limited.fetch)).download(repo, SHA, one),
          )
        ).kind,
      ).toBe("rate-limited");
    });

    it("F-401 IO-14: a length that differs from the tree size is incomplete", async () => {
      const f = fake(() => new Response(new Uint8Array([1, 2])));
      const e = await kindOf(
        createGithubClient({ fetch: f.fetch }).download(repo, SHA, [
          { path: "a.txt", size: 3 },
        ]),
      );
      expect([e.kind, e.path]).toEqual(["incomplete", "a.txt"]);
    });

    it("F-401 IO-14: a content-length smaller than the decoded size (gzip hidden by CORS) is accepted", async () => {
      const f = fake(
        () =>
          new Response(new Uint8Array([1, 2, 3]), {
            headers: { "content-length": "2" },
          }),
      );
      const got = await createGithubClient({ fetch: f.fetch }).download(
        repo,
        SHA,
        [{ path: "a.txt", size: 3 }],
      );
      expect(got.map((d) => [d.path, d.bytes.byteLength])).toEqual([
        ["a.txt", 3],
      ]);
    });

    it("F-401 IO-14: an abort stops everything", async () => {
      const controller = new AbortController();
      const f = fake(
        (_, n) =>
          new Promise<Response>((resolve, reject) => {
            if (n === 3) controller.abort();
            setTimeout(() => resolve(body()), 50);
            controller.signal.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      );
      const e = await kindOf(
        createGithubClient({ fetch: f.fetch }).download(repo, SHA, files, {
          signal: controller.signal,
        }),
      );
      expect(e.kind).toBe("aborted");
      expect(f.calls.length).toBeLessThanOrEqual(8);
    });
  });

  describe("F-402 token, blobs and proxy", () => {
    const TOKEN = "github_pat_F402_unit_fake_token";
    const BLOB = "a".repeat(40);
    const one = [{ path: "a.txt", size: 3, sha: BLOB }];
    const bytes = () => new Response(new Uint8Array([1, 2, 3]));

    it('F-402 step 1 IO-15 ADR-0009: with a token every API request carries Authorization: Bearer <token> and credentials omit; without one the init is exactly {headers: {Accept}, credentials: "omit"}', async () => {
      const f = fake((url) =>
        url.includes("/commits/") ? new Response(SHA) : tree(),
      );
      await createGithubClient({ fetch: f.fetch, token: TOKEN }).list({
        repo,
        ref: null,
      });
      expect(f.calls.map((c) => c.init)).toEqual([
        {
          headers: {
            Accept: "application/vnd.github.sha",
            Authorization: `Bearer ${TOKEN}`,
          },
          credentials: "omit",
        },
        {
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${TOKEN}`,
          },
          credentials: "omit",
        },
      ]);
      const anon = fake(() => new Response(SHA));
      await createGithubClient({ fetch: anon.fetch }).resolveRef(repo, null);
      expect(anon.calls[0]?.init).toEqual({
        headers: { Accept: "application/vnd.github.sha" },
        credentials: "omit",
      });
    });

    it("F-402 step 1 IO-10 ADR-0009: with a token, download reads each planned file from git/blobs/<blob sha> with Accept application/vnd.github.raw+json, makes no raw.githubusercontent.com request, keeps 8 in flight and checks sizes", async () => {
      let flying = 0;
      let peak = 0;
      const many = Array.from({ length: 20 }, (_, i) => ({
        path: `f/${i}.txt`,
        size: 3,
        sha: String(i).padStart(40, "0"),
      }));
      const f = fake(async () => {
        flying += 1;
        peak = Math.max(peak, flying);
        await new Promise((r) => setTimeout(r, 2));
        flying -= 1;
        return bytes();
      });
      const client = createGithubClient({ fetch: f.fetch, token: TOKEN });
      expect(client.authenticated).toBe(true);
      const out = await client.download(repo, SHA, many);
      expect(out).toHaveLength(20);
      expect(peak).toBe(8);
      expect(f.calls.map((c) => c.url)).toEqual(
        many.map(
          (m) =>
            `https://api.github.com/repos/nf-core/fetchngs/git/blobs/${m.sha}`,
        ),
      );
      expect(f.calls.some((c) => c.url.includes("raw.githubusercontent"))).toBe(
        false,
      );
      expect(f.calls[0]?.init.headers).toEqual({
        Accept: "application/vnd.github.raw+json",
        Authorization: `Bearer ${TOKEN}`,
      });
      const short = fake(() => new Response(new Uint8Array([1])));
      const e = await kindOf(
        createGithubClient({ fetch: short.fetch, token: TOKEN }).download(
          repo,
          SHA,
          one,
        ),
      );
      expect([e.kind, e.path]).toEqual(["incomplete", "a.txt"]);
      const noSha = await kindOf(
        createGithubClient({ fetch: f.fetch, token: TOKEN }).download(
          repo,
          SHA,
          [{ path: "a.txt", size: 3 }],
        ),
      );
      expect(noSha.kind).toBe("unexpected");
    });

    it('F-402 ADR-0114: bases replace both origins (relative /github/api and /github/raw); a proxied client sends no Authorization, defaults to blobs, passes credentials "same-origin" when asked, and marks errors authenticated', async () => {
      const bases = { api: "/github/api", raw: "/github/raw" };
      const f = fake((url) =>
        url.includes("/git/blobs/")
          ? bytes()
          : url.includes("/commits/")
            ? new Response(SHA)
            : new Response("{}", { status: 404 }),
      );
      const proxied = createGithubClient({
        fetch: f.fetch,
        bases,
        proxied: true,
        credentials: "same-origin",
      });
      expect(proxied.authenticated).toBe(true);
      await proxied.download(repo, SHA, one);
      await proxied.resolveRef(repo, null);
      expect(f.calls.map((c) => c.url)).toEqual([
        `/github/api/repos/nf-core/fetchngs/git/blobs/${BLOB}`,
        "/github/api/repos/nf-core/fetchngs/commits/HEAD",
      ]);
      for (const c of f.calls) {
        expect(c.init.credentials).toBe("same-origin");
        expect(Object.keys(c.init.headers ?? {})).toEqual(["Accept"]);
      }
      const e = await kindOf(proxied.listTree(repo, SHA));
      expect([e.kind, e.authenticated]).toEqual(["not-found", true]);
      const anon = createGithubClient({ fetch: f.fetch, bases });
      await anon.download(repo, SHA, one).catch(() => undefined);
      expect(f.calls.at(-1)?.url).toBe(
        `/github/raw/nf-core/fetchngs/${SHA}/a.txt`,
      );
      const a = await kindOf(anon.listTree(repo, SHA));
      expect([anon.authenticated, a.authenticated]).toEqual([false, false]);
    });

    it("F-402 IO-15: user() GETs {api}/user and returns the login; 401 is unauthorized; a body without a string login is unexpected", async () => {
      const f = fake(() => Response.json({ login: "octocat", id: 1 }));
      const got = await createGithubClient({
        fetch: f.fetch,
        token: TOKEN,
      }).user();
      expect(got).toEqual({ login: "octocat" });
      expect(f.calls.map((c) => c.url)).toEqual([
        "https://api.github.com/user",
      ]);
      const denied = createGithubClient({
        fetch: fake(() => new Response("{}", { status: 401 })).fetch,
        token: TOKEN,
      });
      const e = await kindOf(denied.user());
      expect([e.kind, e.status, e.authenticated]).toEqual([
        "unauthorized",
        401,
        true,
      ]);
      for (const body of [{ login: 3 }, { name: "x" }, null]) {
        const odd = createGithubClient({
          fetch: fake(() => Response.json(body)).fetch,
          token: TOKEN,
        });
        expect((await kindOf(odd.user())).kind).toBe("unexpected");
      }
    });

    it("F-402 IO-14: a blob 404 is a download error naming the path; a 5xx is retried once; a 401 during download is unauthorized and not retried", async () => {
      const slept: number[] = [];
      const make = (fetch: FetchLike) =>
        createGithubClient({
          fetch,
          token: TOKEN,
          sleep: async (ms) => {
            slept.push(ms);
          },
        });
      const missing = fake(() => new Response("", { status: 404 }));
      const m = await kindOf(make(missing.fetch).download(repo, SHA, one));
      expect([m.kind, m.path, m.status, missing.calls.length]).toEqual([
        "download",
        "a.txt",
        404,
        1,
      ]);
      const flaky = fake((_, n) =>
        n === 1 ? new Response("", { status: 502 }) : bytes(),
      );
      await make(flaky.fetch).download(repo, SHA, one);
      expect(flaky.calls).toHaveLength(2);
      const dead = fake(() => new Response("", { status: 500 }));
      const d = await kindOf(make(dead.fetch).download(repo, SHA, one));
      expect([d.kind, dead.calls.length]).toEqual(["download", 2]);
      const denied = fake(() => new Response("", { status: 401 }));
      const u = await kindOf(make(denied.fetch).download(repo, SHA, one));
      expect([u.kind, denied.calls.length]).toEqual(["unauthorized", 1]);
      const limited = fake(
        () =>
          new Response("", {
            status: 403,
            headers: { "x-ratelimit-remaining": "0" },
          }),
      );
      expect(
        (await kindOf(make(limited.fetch).download(repo, SHA, one))).kind,
      ).toBe("rate-limited");
    });

    it("F-402 step 3 QA-33: no error from any path has the token in its message, stack, JSON.stringify or fields", async () => {
      const leak = (e: GithubError) => {
        const text = [
          e.message,
          e.stack ?? "",
          JSON.stringify(e),
          JSON.stringify(Object.entries(e)),
        ].join("\n");
        expect(text).not.toContain(TOKEN);
      };
      const withToken = (fetch: FetchLike) =>
        createGithubClient({ fetch, token: TOKEN, sleep: async () => {} });
      const responses: Response[] = [];
      const failures: Array<() => Promise<unknown>> = [];
      for (const [status, headers] of [
        [401, {}],
        [403, {}],
        [403, { "x-ratelimit-remaining": "0" }],
        [404, {}],
        [409, {}],
        [422, {}],
        [500, {}],
      ] as const) {
        const res = () => new Response("{}", { status, headers });
        responses.push(res());
        failures.push(() => withToken(fake(res).fetch).resolveRef(repo, null));
        failures.push(() => withToken(fake(res).fetch).user());
        failures.push(() =>
          withToken(fake(res).fetch).download(repo, SHA, one),
        );
      }
      failures.push(() =>
        withToken(async () => {
          throw new TypeError(`Failed to fetch ${TOKEN}`);
        }).resolveRef(repo, null),
      );
      failures.push(() =>
        withToken(async () => {
          throw new DOMException(TOKEN, "AbortError");
        }).user(),
      );
      failures.push(() =>
        withToken(async () => {
          throw new Error(TOKEN);
        }).download(repo, SHA, one),
      );
      failures.push(() =>
        withToken(fake(() => Response.json({ tree: "x" })).fetch).listTree(
          repo,
          SHA,
        ),
      );
      failures.push(() =>
        withToken(fake(() => Response.json({ login: 1 })).fetch).user(),
      );
      for (const run of failures) leak(await kindOf(run()));
    });
  });
});
