import { describe, expect, it } from "vitest";
import type { GithubClient, TreeEntry } from "../../src/github/client";
import {
  ownerProblem,
  ownsAsUser,
  readCreatedRepository,
  repoNameFor,
  repoNameProblem,
  waitForBranchHead,
} from "../../src/github/create-repo";
import { GithubError } from "../../src/github/errors";

const repo = { owner: "o", name: "n" };
const SHA = "a".repeat(40);
const noSleep = async () => {};

const clientWith = (parts: Partial<GithubClient>): GithubClient =>
  parts as unknown as GithubClient;

describe("create repository helpers", () => {
  it('F-413 UX-60: repoNameFor maps project names to valid repository names ("Untitled project" -> "Untitled-project", runs of other characters to one "-", no leading or trailing "-" or ".", at most 100, never "." or "..")', () => {
    expect(repoNameFor("Untitled project")).toBe("Untitled-project");
    expect(repoNameFor("  my   pipe!!line?? ")).toBe("my-pipe-line");
    expect(repoNameFor("a_b.c-d")).toBe("a_b.c-d");
    expect(repoNameFor("..hidden..")).toBe("hidden");
    expect(repoNameFor("é ü")).toBe("");
    expect(repoNameFor("")).toBe("");
    expect(repoNameFor("..")).toBe("");
    expect(repoNameFor("x".repeat(150))).toHaveLength(100);
    expect(repoNameFor(`${"x".repeat(99)} y`)).toBe("x".repeat(99));
  });

  it("F-413 UX-60: repoNameProblem and ownerProblem refuse empty, too long and disallowed names, and accept what GitHub accepts", () => {
    for (const ok of ["a", "my-repo", "My_Repo.v2", "x".repeat(100)])
      expect(repoNameProblem(ok)).toBeNull();
    for (const bad of ["", "x".repeat(101), "a b", "a/b", ".", "..", "é"])
      expect(repoNameProblem(bad)).not.toBeNull();
    for (const ok of ["octo", "Octo-Cat", "a1", "x".repeat(39)])
      expect(ownerProblem(ok)).toBeNull();
    for (const bad of ["", "-a", "a_b", "a b", "x".repeat(40), "a/b"])
      expect(ownerProblem(bad)).not.toBeNull();
  });

  it("F-413 IO-22: ownsAsUser compares owner and login case-insensitively", () => {
    expect(ownsAsUser("Octo", "octo")).toBe(true);
    expect(ownsAsUser("octo", "octo")).toBe(true);
    expect(ownsAsUser("octo-org", "octo")).toBe(false);
  });

  it("F-413 IO-22: waitForBranchHead retries a missing head and an empty-repository 409, then returns the head; gives up after the attempts with an error; never retries a 401", async () => {
    const script: (string | null | GithubError)[] = [
      null,
      new GithubError("empty", "Empty repository."),
      new GithubError("not-found", "Not found."),
      SHA,
    ];
    let calls = 0;
    const waits: number[] = [];
    const client = clientWith({
      async branchHead() {
        const next = script[calls++];
        if (next instanceof GithubError) throw next;
        return next ?? null;
      },
    });
    const head = await waitForBranchHead(client, repo, "main", {
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(head).toBe(SHA);
    expect(calls).toBe(4);
    expect(waits).toEqual([500, 1000, 2000]);

    let never = 0;
    const missing = clientWith({
      async branchHead() {
        never += 1;
        return null;
      },
    });
    await expect(
      waitForBranchHead(missing, repo, "main", {
        attempts: 3,
        sleep: noSleep,
      }),
    ).rejects.toBeInstanceOf(GithubError);
    expect(never).toBe(3);

    let auth = 0;
    const denied = clientWith({
      async branchHead() {
        auth += 1;
        throw new GithubError("unauthorized", "no");
      },
    });
    await expect(
      waitForBranchHead(denied, repo, "main", { sleep: noSleep }),
    ).rejects.toMatchObject({ kind: "unauthorized" });
    expect(auth).toBe(1);
  });

  it("F-413 IO-13: readCreatedRepository returns the head and its tree listing", async () => {
    const entries: TreeEntry[] = [
      {
        path: "README.md",
        mode: "100644",
        type: "blob",
        sha: "b".repeat(40),
        size: 4,
      },
    ];
    const seen: string[] = [];
    const client = clientWith({
      async branchHead(r, branch) {
        seen.push(`head ${r.owner}/${r.name}@${branch}`);
        return SHA;
      },
      async commitTree() {
        return "c".repeat(40);
      },
      async listTree(_r, sha) {
        seen.push(`tree ${sha}`);
        return entries;
      },
    });
    const out = await readCreatedRepository(
      client,
      {
        owner: "Octo",
        name: "p",
        fullName: "Octo/p",
        defaultBranch: "main",
        private: true,
      },
      { sleep: noSleep },
    );
    expect(out).toEqual({ sha: SHA, entries });
    expect(seen[0]).toBe("head Octo/p@main");
  });
});
