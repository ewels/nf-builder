import { describe, expect, it } from "vitest";
import { createGithubClient, type FetchLike } from "../../src/github/client";
import { GithubError } from "../../src/github/errors";

const repo = { owner: "o", name: "n" };
const SHA = "a".repeat(40);
const TOKEN = "github_pat_SECRET123";

interface Call {
  url: string;
  init: RequestInit;
}

function fake(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, init };
    calls.push(call);
    return respond(call);
  };
  return { calls, fetch };
}

const rejection = async (p: Promise<unknown>): Promise<GithubError> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GithubError);
    return e as GithubError;
  }
  throw new Error("did not reject");
};

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

describe("GitHub client writes", () => {
  it("F-409 IO-17: each write sends method, JSON body, Content-Type, Accept and Bearer to the right URL; branch names with slashes are encoded per segment", async () => {
    const f = fake((c) =>
      c.url.endsWith("/git/commits")
        ? json({ sha: SHA, html_url: "https://example.test/c" }, 201)
        : c.url.endsWith("/git/refs") || c.url.includes("/git/refs/heads/")
          ? json({}, 200)
          : json({ sha: SHA }, 201),
    );
    const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
    await c.createBlob(repo, new TextEncoder().encode("hi"));
    await c.createBlob(repo, new Uint8Array([0, 255, 1]));
    await c.createTree(repo, "b".repeat(40), [
      { path: "a", mode: "100644", type: "blob", sha: SHA },
      { path: "b", mode: "100644", type: "blob", sha: null },
    ]);
    const made = await c.createCommit(repo, {
      message: "m",
      tree: "t",
      parents: [SHA],
    });
    await c.updateBranch(repo, "feat/x y", SHA);
    await c.createBranch(repo, "nf-builder/2026-12-16-1", SHA);
    expect(made).toEqual({ sha: SHA, htmlUrl: "https://example.test/c" });
    const api = "https://api.github.com/repos/o/n/git";
    expect(f.calls.map((x) => [x.init.method, x.url])).toEqual([
      ["POST", `${api}/blobs`],
      ["POST", `${api}/blobs`],
      ["POST", `${api}/trees`],
      ["POST", `${api}/commits`],
      ["PATCH", `${api}/refs/heads/feat/x%20y`],
      ["POST", `${api}/refs`],
    ]);
    for (const x of f.calls)
      expect(x.init.headers).toEqual({
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
      });
    const bodies = f.calls.map((x) => JSON.parse(String(x.init.body)));
    expect(bodies[0]).toEqual({ content: "aGk=", encoding: "base64" });
    expect(bodies[1]).toEqual({ content: "AP8B", encoding: "base64" });
    expect(bodies[2]).toEqual({
      base_tree: "b".repeat(40),
      tree: [
        { path: "a", mode: "100644", type: "blob", sha: SHA },
        { path: "b", mode: "100644", type: "blob", sha: null },
      ],
    });
    expect(bodies[3]).toEqual({ message: "m", tree: "t", parents: [SHA] });
    expect(bodies[4]).toEqual({ sha: SHA, force: false });
    expect(bodies[5]).toEqual({
      ref: "refs/heads/nf-builder/2026-12-16-1",
      sha: SHA,
    });
  });

  it("F-409 IO-17: tagExists is true on 200 and false on 404, per-segment encoded", async () => {
    const f = fake((c) =>
      c.url.endsWith("/tags/rel/v1")
        ? json({ ref: "refs/tags/rel/v1" })
        : json({ message: "Not Found" }, 404),
    );
    const c = createGithubClient({ fetch: f.fetch });
    expect(await c.tagExists(repo, "rel/v1")).toBe(true);
    expect(await c.tagExists(repo, "nope")).toBe(false);
    expect(f.calls.map((x) => x.url)).toEqual([
      "https://api.github.com/repos/o/n/git/ref/tags/rel/v1",
      "https://api.github.com/repos/o/n/git/ref/tags/nope",
    ]);
  });

  it("F-409 IO-17: branchHead is null on 404; branchesWithPrefix strips refs/heads/; commitTree returns tree.sha", async () => {
    const f = fake((c) => {
      if (c.url.includes("/git/ref/heads/gone"))
        return json({ message: "Not Found" }, 404);
      if (c.url.includes("/git/ref/heads/"))
        return json({ object: { sha: SHA } });
      if (c.url.includes("/git/matching-refs/"))
        return json([
          { ref: "refs/heads/nf-builder/2026-12-16-1" },
          { ref: "refs/heads/nf-builder/2026-12-16-2" },
        ]);
      if (c.url.endsWith("/repos/o/n")) return json({ default_branch: "main" });
      return json({ tree: { sha: "b".repeat(40) } });
    });
    const c = createGithubClient({ fetch: f.fetch });
    expect(await c.branchHead(repo, "gone")).toBeNull();
    expect(await c.branchHead(repo, "feat/a")).toBe(SHA);
    expect(await c.branchesWithPrefix(repo, "nf-builder/2026-12-16-")).toEqual([
      "nf-builder/2026-12-16-1",
      "nf-builder/2026-12-16-2",
    ]);
    expect(await c.commitTree(repo, SHA)).toBe("b".repeat(40));
    expect(await c.repository(repo)).toEqual({ defaultBranch: "main" });
    expect(f.calls.map((x) => x.url)).toEqual([
      "https://api.github.com/repos/o/n/git/ref/heads/gone",
      "https://api.github.com/repos/o/n/git/ref/heads/feat/a",
      "https://api.github.com/repos/o/n/git/matching-refs/heads/nf-builder/2026-12-16-",
      `https://api.github.com/repos/o/n/git/commits/${SHA}`,
      "https://api.github.com/repos/o/n",
    ]);
  });

  it("F-409 ADR-0114: updateBranch maps 422 not-fast-forward, createBranch maps 422 exists; 401 is unauthorized; 403/404 on a write is no-write-access; a workflow refusal is workflow-permission", async () => {
    const reply = (status: number, message: string) =>
      createGithubClient({
        fetch: fake(() => json({ message }, status)).fetch,
        token: TOKEN,
      });
    expect(
      await reply(422, "Update is not a fast forward").updateBranch(
        repo,
        "main",
        SHA,
      ),
    ).toBe("not-fast-forward");
    expect(
      await reply(422, "Reference already exists").createBranch(repo, "b", SHA),
    ).toBe("exists");
    const kind = async (status: number, message = "x") =>
      (
        await rejection(
          reply(status, message).createBlob(repo, new Uint8Array([97])),
        )
      ).kind;
    expect(await kind(401)).toBe("unauthorized");
    expect(await kind(403)).toBe("no-write-access");
    expect(await kind(404)).toBe("no-write-access");
    expect(await kind(422, "Validation Failed")).toBe("rejected");
    expect(await kind(500)).toBe("unexpected");
    expect(
      await kind(404, "Refusing to allow a PAT to create or update workflow"),
    ).toBe("workflow-permission");
    // ADR 0118 point 5: any other 422 on the ref update also falls back to a new branch
    for (const message of [
      "Protected branch update failed for refs/heads/main.",
      "Required status check is expected",
    ])
      expect(await reply(422, message).updateBranch(repo, "main", SHA)).toBe(
        "not-fast-forward",
      );
    // but a 422 about workflows is still a permission problem
    expect(
      (
        await rejection(
          reply(422, "refusing to update workflow files").updateBranch(
            repo,
            "main",
            SHA,
          ),
        )
      ).kind,
    ).toBe("workflow-permission");
    // a secondary rate limit is not "no write access"
    const limited = await rejection(
      createGithubClient({
        fetch: fake(() => json({}, 403, { "retry-after": "7" })).fetch,
        token: TOKEN,
      }).createBlob(repo, new Uint8Array([97])),
    );
    expect(limited.kind).toBe("refused");
    expect(limited.retryAfterSeconds).toBe(7);
  });

  it("F-409 step 3 QA-33: no write error (each status, a TypeError, an abort, a bad body) carries the token or GitHub's message in message, stack, fields or JSON.stringify", async () => {
    const secretText = "Detail that GitHub wrote";
    const cases: FetchLike[] = [];
    for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 502])
      cases.push(async () =>
        json(
          { message: `${secretText} ${TOKEN}`, documentation_url: TOKEN },
          status,
        ),
      );
    cases.push(async () => {
      throw new TypeError(`Failed to fetch ${TOKEN}`);
    });
    cases.push(async () => {
      throw new DOMException(`aborted ${TOKEN}`, "AbortError");
    });
    cases.push(async () => new Response(`not json ${TOKEN}`, { status: 422 }));
    for (const fetch of cases) {
      const c = createGithubClient({ fetch, token: TOKEN });
      for (const run of [
        () => c.createBlob(repo, new Uint8Array([97])),
        () => c.createTree(repo, "t", []),
        () => c.createCommit(repo, { message: "m", tree: "t", parents: [] }),
        () => c.updateBranch(repo, "main", SHA),
        () => c.createBranch(repo, "b", SHA),
      ]) {
        let error: GithubError | null = null;
        try {
          await run();
        } catch (e) {
          error = e as GithubError;
        }
        if (error === null) continue;
        expect(error).toBeInstanceOf(GithubError);
        const { remoteMessage, ...fields } = error as GithubError & {
          remoteMessage: string | null;
        };
        const text = `${error.message}\n${error.stack}\n${JSON.stringify(fields)}`;
        // only a rejected write keeps GitHub's words, and never the token
        expect(remoteMessage === null || error.kind === "rejected").toBe(true);
        expect(JSON.stringify(error)).not.toContain(TOKEN);
        expect(text).not.toContain(TOKEN);
        expect(text).not.toContain(secretText);
      }
    }
  });

  it("F-411 ADR-0117: readBlob GETs git/blobs/<sha> with the raw Accept, anonymously when there's no token", async () => {
    const f = fake(() => new Response(new Uint8Array([1, 2, 3])));
    const bytes = await createGithubClient({ fetch: f.fetch }).readBlob(
      repo,
      SHA,
    );
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array([1, 2, 3]));
    expect(f.calls[0]?.url).toBe(
      `https://api.github.com/repos/o/n/git/blobs/${SHA}`,
    );
    expect(f.calls[0]?.init.headers).toEqual({
      Accept: "application/vnd.github.raw+json",
    });
  });
});

describe("GitHub client create repository", () => {
  const created = {
    name: "p",
    full_name: "Octo/p",
    private: true,
    default_branch: "main",
    owner: { login: "Octo" },
  };
  const request = { owner: "Octo", org: false, name: "p", private: true };

  it("F-413 IO-22: createRepository posts {name, private, auto_init: true} to /user/repos, or to /orgs/{owner}/repos when org, with the token header and no hash_algorithm, and returns owner, name, full name and default branch", async () => {
    const f = fake(() => json(created, 201));
    const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
    const made = await c.createRepository(request);
    expect(made).toEqual({
      owner: "Octo",
      name: "p",
      fullName: "Octo/p",
      defaultBranch: "main",
      private: true,
    });
    await c.createRepository({ ...request, owner: "my-org", org: true });
    expect(f.calls.map((x) => [x.init.method, x.url])).toEqual([
      ["POST", "https://api.github.com/user/repos"],
      ["POST", "https://api.github.com/orgs/my-org/repos"],
    ]);
    const first = f.calls[0]?.init;
    expect(JSON.parse(String(first?.body))).toEqual({
      name: "p",
      private: true,
      auto_init: true,
    });
    expect(String(first?.body)).not.toContain("hash_algorithm");
    expect(
      (first?.headers as Record<string, string> | undefined)?.Authorization,
    ).toBe(`Bearer ${TOKEN}`);
  });

  it("F-413 step 3 IO-22: a 422 whose errors[].message says the name already exists is repo-exists; 403 and 404 are repo-create-refused; another 422 is rejected with GitHub's errors[].message; 401 is unauthorized; x-ratelimit-remaining 0 is rate-limited", async () => {
    const kind = async (res: Response) => {
      const f = fake(() => res);
      const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
      return rejection(c.createRepository(request));
    };
    const exists = await kind(
      json(
        {
          message: "Repository creation failed.",
          errors: [
            { field: "name", message: "name already exists on this account" },
          ],
        },
        422,
      ),
    );
    expect(exists.kind).toBe("repo-exists");
    expect(
      (await kind(json({ message: "Resource not accessible" }, 403))).kind,
    ).toBe("repo-create-refused");
    expect((await kind(json({ message: "Not Found" }, 404))).kind).toBe(
      "repo-create-refused",
    );
    const other = await kind(
      json(
        {
          message: "Repository creation failed.",
          errors: [{ message: "name is too long" }],
        },
        422,
      ),
    );
    expect(other.kind).toBe("rejected");
    expect(other.remoteMessage).toBe("name is too long");
    expect(other.remoteField).toBeNull();
    const named = await kind(
      json(
        {
          message: "Repository creation failed.",
          errors: [{ field: "name", message: "name is too long" }],
        },
        422,
      ),
    );
    expect(named.remoteField).toBe("name");
    expect((await kind(json({ message: "Bad" }, 401))).kind).toBe(
      "unauthorized",
    );
    expect(
      (
        await kind(
          json({ message: "x" }, 403, { "x-ratelimit-remaining": "0" }),
        )
      ).kind,
    ).toBe("rate-limited");
  });

  it("F-413 QA-33: a token echoed in a create-repo 422 message or errors[].message is replaced by [token] in remoteMessage, and no error message holds it", async () => {
    const f = fake(() =>
      json(
        {
          message: `bad ${TOKEN}`,
          errors: [{ field: "name", message: `nope ${TOKEN} nope` }],
        },
        422,
      ),
    );
    const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
    const error = await rejection(c.createRepository(request));
    expect(error.kind).toBe("rejected");
    expect(error.remoteMessage).toBe("nope [token] nope");
    expect(error.message).not.toContain(TOKEN);
    expect(error.remoteMessage).not.toContain(TOKEN);
    const g = fake(() => json({ message: `bad ${TOKEN}` }, 422));
    const only = await rejection(
      createGithubClient({ fetch: g.fetch, token: TOKEN }).createRepository(
        request,
      ),
    );
    expect(only.remoteMessage).toBe("bad [token]");
  });

  it("F-413 QA-33: a token straddling character 300 of errors[].message, and a non-string message beside errors[], leave no token fragment in remoteMessage", async () => {
    const fragment = TOKEN.slice(0, 8);
    const straddling = `${"x".repeat(290)}${TOKEN}`;
    for (const body of [
      { message: "Validation Failed", errors: [{ message: straddling }] },
      { message: 42, errors: [{ message: straddling }] },
    ]) {
      const f = fake(() => json(body, 422));
      const error = await rejection(
        createGithubClient({ fetch: f.fetch, token: TOKEN }).createRepository(
          request,
        ),
      );
      expect(error.kind).toBe("rejected");
      expect(error.remoteMessage).toContain("[token]");
      expect(error.remoteMessage).not.toContain(fragment);
    }
  });

  it("F-413 IO-22: a 201 without full_name or default_branch is unexpected", async () => {
    for (const body of [
      { ...created, full_name: "nope" },
      { ...created, default_branch: "" },
      { ...created, owner: {} },
    ]) {
      const f = fake(() => json(body, 201));
      const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
      expect((await rejection(c.createRepository(request))).kind).toBe(
        "unexpected",
      );
    }
  });

  it("F-409 ADR-0118: write errors other than create-repo classify as before", async () => {
    const f = fake(() =>
      json(
        { message: "Resource not accessible by personal access token" },
        403,
      ),
    );
    const c = createGithubClient({ fetch: f.fetch, token: TOKEN });
    expect(
      (await rejection(c.createBlob(repo, new Uint8Array([1])))).kind,
    ).toBe("no-write-access");
    const g = fake(() => json({ message: "refusing to allow workflow" }, 404));
    const d = createGithubClient({ fetch: g.fetch, token: TOKEN });
    expect(
      (await rejection(d.createBlob(repo, new Uint8Array([1])))).kind,
    ).toBe("workflow-permission");
  });
});
