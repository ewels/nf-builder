import { describe, expect, it } from "vitest";
import { createGithubClient, type FetchLike } from "../../src/github/client";
import type { GithubError } from "../../src/github/errors";
import {
  branchName,
  branchNameProblem,
  checkTarget,
  firstFreeBranch,
  type PushDestination,
  type PushFile,
  type PushRequest,
  pushChanges,
} from "../../src/github/push";
import {
  blobSha,
  createFakeRemote,
  type FakeRemote,
} from "../fixtures/github/fake-remote";

const repo = { owner: "o", name: "n" };
const enc = (s: string) => new TextEncoder().encode(s);
const date = new Date(2026, 11, 16, 12);
const day = "2026-12-16";

const setup = () => {
  const remote = createFakeRemote({
    repo: "o/n",
    files: {
      "main.nf": { text: "old\n" },
      "bin/run.sh": { text: "#!/bin/sh\n", mode: "100755" },
      "gone.txt": { text: "bye\n" },
      "keep.txt": { text: "kept\n" },
      "data.bin": { bytes: new Uint8Array([0, 1, 2]) },
    },
  });
  const client = (fetch: FetchLike = remote.fetchFor()) =>
    createGithubClient({ fetch, token: "tok_secret" });
  return { remote, client };
};

const file = (
  path: string,
  text: string,
  mode: "100644" | "100755" = "100644",
): PushFile => ({
  path,
  mode,
  text,
  sha: blobSha(enc(text)),
});

const request = (
  remote: FakeRemote,
  target: PushDestination,
  over: Partial<PushRequest> = {},
): PushRequest => ({
  repo,
  repoSlug: "o/n",
  base: remote.initialCommit,
  target,
  files: [
    file("main.nf", "new\n"),
    file("docs/usage.md", "usage\n"),
    {
      path: "data.bin",
      mode: "100644",
      bytes: new Uint8Array([9, 9]),
      sha: blobSha(new Uint8Array([9, 9])),
    },
  ],
  deleted: [{ path: "gone.txt", mode: "100644" }],
  message: "Update",
  ...over,
});

const branchCheck: PushDestination = { kind: "branch", branch: "main" };
const newBranch = (branch: string, compareBase = "main"): PushDestination => ({
  kind: "new-branch",
  branch,
  compareBase,
});

describe("pushChanges", () => {
  it("F-409 step 1 IO-17: with the head at source.sha, one commit parented on it whose tree has the edited and added files, drops the deleted one, keeps unimported files and the baseline modes, and the branch fast-forwards with force false", async () => {
    const { remote, client } = setup();
    const c = client();
    const check = await checkTarget(c, repo, {
      ref: "main",
      sha: remote.initialCommit,
    });
    expect(check.target).toEqual({ kind: "branch", branch: "main" });
    const result = await pushChanges(c, request(remote, branchCheck));
    expect(result).toMatchObject({
      branch: "main",
      created: false,
      compareUrl: null,
      commitUrl: `https://github.com/o/n/commit/${result.commit}`,
    });
    expect(remote.headOf("main")).toBe(result.commit);
    expect(remote.parentsOf(result.commit)).toEqual([remote.initialCommit]);
    expect(remote.messageOf(result.commit)).toBe("Update");
    const tree = remote.treeOf(result.commit);
    expect([...tree.keys()].sort()).toEqual([
      "bin/run.sh",
      "data.bin",
      "docs/usage.md",
      "keep.txt",
      "main.nf",
    ]);
    expect(tree.get("bin/run.sh")?.mode).toBe("100755");
    expect(remote.blobText(tree.get("main.nf")?.sha ?? "")).toBe("new\n");
    expect([
      ...(remote.blobBytes(tree.get("data.bin")?.sha ?? "") ?? []),
    ]).toEqual([9, 9]);
    const patch = remote.requests.find((r) => r.method === "PATCH");
    expect(patch?.body).toEqual({ sha: result.commit, force: false });
    expect(
      remote.requests.every((r) => r.method === "GET" || r.authorization),
    ).toBe(true);
  });

  it("F-409 step 1 IO-17: blobs are created one at a time by default (no overlap in the fake), with progress for blobs, tree, commit and ref", async () => {
    const { remote, client } = setup();
    const steps: string[] = [];
    await pushChanges(client(), request(remote, branchCheck), {
      onProgress: (s, d, t) => steps.push(`${s} ${d}/${t}`),
    });
    expect(remote.maxConcurrent()).toBe(1);
    expect(steps).toEqual([
      "blobs 0/3",
      "blobs 1/3",
      "blobs 2/3",
      "blobs 3/3",
      "tree 0/1",
      "tree 1/1",
      "commit 0/1",
      "commit 1/1",
      "ref 0/1",
      "ref 1/1",
    ]);
  });

  it("F-409 step 2 IO-17: with the head moved, checkTarget says new-branch moved; the push creates exactly the branch the user named and returns the compare URL against the branch", async () => {
    const { remote, client } = setup();
    const moved = remote.moveBranch("main");
    const c = client();
    const check = await checkTarget(c, repo, {
      ref: "main",
      sha: remote.initialCommit,
    });
    expect(check).toEqual({
      target: { kind: "new-branch", reason: "moved", compareBase: "main" },
      head: moved,
      branch: "main",
    });
    const result = await pushChanges(
      c,
      request(remote, newBranch("feature/my-edits")),
    );
    expect(result).toMatchObject({
      branch: "feature/my-edits",
      created: true,
    });
    expect(result.compareUrl).toBe(
      "https://github.com/o/n/compare/main...feature/my-edits?expand=1",
    );
    expect(remote.headOf("main")).toBe(moved);
    expect(remote.headOf("feature/my-edits")).toBe(result.commit);
    expect(remote.branches().sort()).toEqual(["feature/my-edits", "main"]);
  });

  it("F-409 IO-17 ADR-0114: a tag or 40-hex ref import always targets a new branch whose compare base is the default branch; a null ref resolves the default branch", async () => {
    const { remote, client } = setup();
    const c = client();
    remote.addTag("v1.0");
    for (const ref of ["v1.0", remote.initialCommit]) {
      const check = await checkTarget(c, repo, {
        ref,
        sha: remote.initialCommit,
      });
      expect(check.target).toMatchObject({
        kind: "new-branch",
        compareBase: "main",
      });
      expect(check.head).toBeNull();
      const result = await pushChanges(
        c,
        request(remote, newBranch(`nf-builder/${day}-${ref.length}`)),
      );
      expect(result.compareUrl).toContain("/compare/main...nf-builder/");
    }
    const none = await checkTarget(c, repo, {
      ref: null,
      sha: remote.initialCommit,
    });
    expect(none).toEqual({
      target: { kind: "branch", branch: "main" },
      head: remote.initialCommit,
      branch: "main",
    });
  });

  it("F-409 IO-17 ADR-0114: a fast-forward that loses the race (PATCH 422) throws not-fast-forward, creates no ref and leaves the branch alone", async () => {
    const { remote, client } = setup();
    const real = remote.fetchFor();
    const racing: FetchLike = async (url, init) => {
      if (init.method === "PATCH") remote.moveBranch("main");
      return real(url, init);
    };
    const moved = () => remote.headOf("main");
    await expect(
      pushChanges(client(racing), request(remote, branchCheck)),
    ).rejects.toMatchObject({ kind: "not-fast-forward" });
    expect(moved()).not.toBe(remote.initialCommit);
    expect(remote.branches()).toEqual(["main"]);
    expect(
      remote.requests.some(
        (r) => r.method === "POST" && r.path.endsWith("/git/refs"),
      ),
    ).toBe(false);
  });

  it("F-409 IO-17: a new-branch push creates exactly the named branch with one POST git/refs and leaves main untouched", async () => {
    const { remote, client } = setup();
    const result = await pushChanges(
      client(),
      request(remote, newBranch("nf-builder/mine")),
    );
    expect(result).toMatchObject({
      branch: "nf-builder/mine",
      created: true,
    });
    const posts = remote.requests.filter(
      (r) => r.method === "POST" && r.path.endsWith("/git/refs"),
    );
    expect(posts.map((r) => r.body)).toEqual([
      { ref: "refs/heads/nf-builder/mine", sha: result.commit },
    ]);
    expect(remote.headOf("main")).toBe(remote.initialCommit);
    expect(remote.requests.some((r) => r.method === "PATCH")).toBe(false);
  });

  it("F-409 IO-17: a name that exists on GitHub throws ref-exists, with no retry under another name and nothing updated", async () => {
    const { remote, client } = setup();
    remote.addBranch(branchName(date, 1));
    await expect(
      pushChanges(client(), request(remote, newBranch(branchName(date, 1)))),
    ).rejects.toMatchObject({ kind: "ref-exists" });
    expect(remote.branches().sort()).toEqual(["main", branchName(date, 1)]);
    expect(remote.headOf("main")).toBe(remote.initialCommit);
    expect(
      remote.requests.filter(
        (r) => r.method === "POST" && r.path.endsWith("/git/refs"),
      ),
    ).toHaveLength(1);
  });

  it("F-409 IO-17: branchNameProblem accepts ordinary names and rejects empty, invalid ref names and the imported branch", () => {
    for (const ok of [
      "feature/my-edits",
      `nf-builder/${day}-1`,
      "a.b",
      "x@y",
      "release-1.0",
      "feature/HEAD",
      "locked/lock",
    ])
      expect(branchNameProblem(ok, "main")).toBeNull();
    expect(branchNameProblem("", "main")).toBe("Enter a branch name.");
    expect(branchNameProblem("main", "main")).toContain("imported branch");
    expect(branchNameProblem("main", null)).toBeNull();
    for (const bad of [
      "a b",
      "a\tb",
      "a~b",
      "a^b",
      "a:b",
      "a?b",
      "a*b",
      "a[b",
      "a\\b",
      "a..b",
      "a@{b",
      "@",
      "-a",
      "/a",
      "a//b",
      "a/",
      "a.",
      "a.lock",
      "a.lock/b",
      "x/y.lock/z",
      "HEAD",
      "x/.hidden",
      ".hidden",
      "a\u007fb",
    ])
      expect(
        branchNameProblem(bad, "main"),
        JSON.stringify(bad),
      ).not.toBeNull();
  });

  it("F-409 IO-17 ADR-0118: a non-hex ref that is no branch and no tag is branch-gone (with the default branch as compare base); a null head for a tag stays not-a-branch", async () => {
    const { remote, client } = setup();
    remote.addTag("v1.0");
    const c = client();
    expect(
      await checkTarget(c, repo, { ref: "deleted", sha: remote.initialCommit }),
    ).toEqual({
      target: {
        kind: "new-branch",
        reason: "branch-gone",
        compareBase: "main",
      },
      head: null,
      branch: "deleted",
    });
    expect(
      (await checkTarget(c, repo, { ref: "v1.0", sha: remote.initialCommit }))
        .target,
    ).toMatchObject({ reason: "not-a-branch" });
  });

  it("F-409 IO-17 ADR-0118 point 5: a protected-branch 422 on the fast-forward PATCH throws not-fast-forward and leaves the branch alone", async () => {
    const { remote, client } = setup();
    const real = remote.fetchFor();
    const protectedMain: FetchLike = async (url, init) =>
      init.method === "PATCH"
        ? new Response(
            JSON.stringify({
              message: "Protected branch update failed for refs/heads/main.",
            }),
            { status: 422, headers: { "content-type": "application/json" } },
          )
        : real(url, init);
    await expect(
      pushChanges(client(protectedMain), request(remote, branchCheck)),
    ).rejects.toMatchObject({ kind: "not-fast-forward" });
    expect(remote.headOf("main")).toBe(remote.initialCommit);
    expect(remote.branches()).toEqual(["main"]);
  });

  it("F-409 IO-17 ADR-0118: every blob is sent as base64 of the stored bytes (text as UTF-8, CRLF and non-ASCII kept) and a deleted file keeps its baseline mode", async () => {
    const { remote, client } = setup();
    const text = "caf\u00e9\r\nline\n";
    const run = await pushChanges(
      client(),
      request(remote, branchCheck, {
        files: [file("main.nf", text)],
        deleted: [{ path: "bin/run.sh", mode: "100755" }],
      }),
    );
    const blobs = remote.requests.filter((r) => r.path.endsWith("/git/blobs"));
    expect(blobs.map((r) => r.body)).toEqual([
      { content: Buffer.from(text).toString("base64"), encoding: "base64" },
    ]);
    const tree = remote.requests.find((r) => r.path.endsWith("/git/trees"));
    expect(
      (tree?.body as { tree: { path: string; mode: string }[] } | undefined)
        ?.tree,
    ).toContainEqual({
      path: "bin/run.sh",
      mode: "100755",
      type: "blob",
      sha: null,
    });
    expect(remote.treeOf(run.commit).has("bin/run.sh")).toBe(false);
  });

  it("F-409 IO-17: a returned blob SHA that differs from the local SHA stops before any tree is created", async () => {
    const { remote, client } = setup();
    const bad = request(remote, branchCheck, {
      files: [{ ...file("main.nf", "new\n"), sha: "0".repeat(40) }],
    });
    await expect(pushChanges(client(), bad)).rejects.toMatchObject({
      kind: "unexpected",
      message: "GitHub stored main.nf differently. Nothing was pushed.",
    });
    expect(remote.requests.some((r) => r.path.endsWith("/git/trees"))).toBe(
      false,
    );
    expect(remote.headOf("main")).toBe(remote.initialCommit);
  });

  it("F-409 step 3 IO-18: on 401, 403, 404 or network at any step, pushChanges rejects and the remote ref is unchanged", async () => {
    const stages = [
      "/git/blobs",
      "/git/trees",
      "/git/commits",
      "/git/refs/heads/main",
    ];
    const outcomes: [string, number | "network"][] = [
      ["unauthorized", 401],
      ["no-write-access", 403],
      ["no-write-access", 404],
      ["network", "network"],
    ];
    for (const stage of stages)
      for (const [kind, how] of outcomes) {
        const { remote, client } = setup();
        const real = remote.fetchFor();
        const failing: FetchLike = async (url, init) => {
          if (init.method !== "GET" && url.endsWith(stage)) {
            if (how === "network") throw new TypeError("Failed to fetch");
            return Response.json({ message: "x" }, { status: how });
          }
          return real(url, init);
        };
        await expect(
          pushChanges(client(failing), request(remote, branchCheck)),
        ).rejects.toMatchObject({ kind });
        expect(remote.headOf("main")).toBe(remote.initialCommit);
        expect(remote.branches()).toEqual(["main"]);
      }
  });

  it("F-409 IO-17: firstFreeBranch and branchName use the local date and the smallest free n", () => {
    expect(branchName(new Date(2026, 0, 5, 23, 59), 3)).toBe(
      "nf-builder/2026-01-05-3",
    );
    expect(firstFreeBranch([], date)).toBe(`nf-builder/${day}-1`);
    expect(
      firstFreeBranch(
        [
          `nf-builder/${day}-1`,
          `nf-builder/${day}-3`,
          "nf-builder/2026-12-15-2",
        ],
        date,
      ),
    ).toBe(`nf-builder/${day}-2`);
  });

  it("F-409 ADR-0118 point 4: retry-after is honoured once per request; more than 400 write requests are refused before any write", async () => {
    const { remote, client } = setup();
    const real = remote.fetchFor();
    let limited = 0;
    const slept: number[] = [];
    const limiting: FetchLike = async (url, init) => {
      if (init.method === "POST" && url.endsWith("/git/blobs") && limited < 2) {
        limited += 1;
        return Response.json(
          {},
          { status: 403, headers: { "retry-after": "3" } },
        );
      }
      return real(url, init);
    };
    // the second 403 on the same request is not retried again
    await expect(
      pushChanges(client(limiting), request(remote, branchCheck), {
        sleep: async (ms) => void slept.push(ms),
      }),
    ).rejects.toMatchObject({ kind: "refused" });
    expect(slept).toEqual([3000]);
    limited = 1;
    await pushChanges(client(limiting), request(remote, branchCheck), {
      sleep: async (ms) => void slept.push(ms),
    });
    expect(slept).toEqual([3000, 3000]);
    const many = Array.from({ length: 398 }, (_, i) =>
      file(`f${i}.txt`, `${i}`),
    );
    const before = remote.requests.length;
    const error = await pushChanges(
      client(),
      request(remote, branchCheck, { files: many }),
    ).catch((e) => e as GithubError);
    expect(error).toMatchObject({ kind: "rejected" });
    expect(remote.requests.length).toBe(before);
  });

  it("F-409 ADR-0118 point 5: with .github/workflows/ touched, a 403, 404 or 422 on the ref update is workflow-permission; without, 403 is no-write-access", async () => {
    for (const status of [403, 404, 422]) {
      const { remote, client } = setup();
      const real = remote.fetchFor();
      const refuse: FetchLike = async (url, init) =>
        init.method === "PATCH"
          ? Response.json(
              {
                // a 422 without "workflow" in it is a fast-forward problem (not-fast-forward)
                message:
                  status === 422
                    ? "refusing to allow a token to update workflow"
                    : "Refused",
              },
              { status },
            )
          : real(url, init);
      const withWorkflow = request(remote, branchCheck, {
        files: [file(".github/workflows/ci.yml", "on: push\n")],
      });
      await expect(
        pushChanges(client(refuse), withWorkflow),
      ).rejects.toMatchObject({
        kind: "workflow-permission",
      });
      if (status === 403)
        await expect(
          pushChanges(client(refuse), request(remote, branchCheck)),
        ).rejects.toMatchObject({ kind: "no-write-access" });
    }
  });
});
