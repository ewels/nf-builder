import { GithubError } from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import {
  createRepoProblem,
  creationProblem,
} from "../src/github/create-repo-messages";

const ctx = { owner: "octo", name: "pipe", org: false, studio: false };
const SECRET = "ghp_secret123";

describe("F-413 create repository messages", () => {
  it("F-413 step 3 QA-33: createRepoProblem puts repo-exists on Repository name and a refusal on Owner, names Repository creation, words the organisation and Studio cases, offers sign-in for 401 outside a Studio, and every message says nothing was created and holds no token", () => {
    const exists = createRepoProblem(new GithubError("repo-exists", "x"), ctx);
    expect(exists.field).toBe("name");
    expect(exists.message).toBe(
      "octo/pipe already exists on GitHub. Choose another repository name. Nothing was created.",
    );

    const refused = createRepoProblem(
      new GithubError("repo-create-refused", "x"),
      ctx,
    );
    expect(refused.field).toBe("owner");
    expect(refused.message).toContain("Repository creation: Read and write");
    expect(refused.message).not.toMatch(/administration/i);

    const org = createRepoProblem(new GithubError("repo-create-refused", "x"), {
      ...ctx,
      owner: "acme",
      org: true,
    });
    expect(org.field).toBe("owner");
    expect(org.message).toContain("acme");
    expect(org.message).toContain("organisation");

    const studio = createRepoProblem(
      new GithubError("repo-create-refused", "x"),
      { ...ctx, studio: true },
    );
    expect(studio.message).toBe(
      "This Studio's token can't create repositories. Give the Studio's GITHUB_TOKEN secret the Repository creation: Read and write permission, then restart the Studio. Nothing was created.",
    );

    expect(
      createRepoProblem(new GithubError("unauthorized", "x"), ctx),
    ).toMatchObject({ signIn: true, field: null });
    expect(
      createRepoProblem(new GithubError("unauthorized", "x"), {
        ...ctx,
        studio: true,
      }).signIn,
    ).toBe(false);

    const rejected = createRepoProblem(
      new GithubError("rejected", "x", {
        remoteMessage: `name is reserved [token]`,
      }),
      ctx,
    );
    expect(rejected.field).toBeNull();
    expect(rejected.message).toBe(
      "GitHub refused the repository: name is reserved [token]. Nothing was created.",
    );
    const named = createRepoProblem(
      new GithubError("rejected", "x", {
        remoteMessage: "Name is too long.",
        remoteField: "name",
      }),
      ctx,
    );
    expect(named.field).toBe("name");
    expect(named.message).toBe(
      "GitHub refused the repository: Name is too long. Nothing was created.",
    );

    const all = [
      exists,
      refused,
      org,
      studio,
      createRepoProblem(new GithubError("unauthorized", "x"), ctx),
      createRepoProblem(new GithubError("network", "x"), ctx),
      createRepoProblem(
        new GithubError("rate-limited", "x", { retryAfterSeconds: 30 }),
        ctx,
      ),
      createRepoProblem(new GithubError("refused", "x"), ctx),
      createRepoProblem(new GithubError("aborted", "x"), ctx),
      createRepoProblem(
        new GithubError("unexpected", SECRET, { status: 500 }),
        ctx,
      ),
      createRepoProblem(new Error(SECRET), ctx),
      rejected,
    ];
    for (const p of all) {
      expect(p.message, p.message).toContain("Nothing was created.");
      expect(p.message).not.toContain(SECRET);
    }
    expect(
      createRepoProblem(
        new GithubError("unexpected", "x", { status: 500 }),
        ctx,
      ).message,
    ).toBe("GitHub answered with an error (HTTP 500). Nothing was created.");
    expect(
      createRepoProblem(new GithubError("network", "x"), ctx).message,
    ).toBe(
      "Couldn't reach GitHub. Check your connection and try again. Nothing was created.",
    );
    expect(
      createRepoProblem(new GithubError("aborted", "x"), ctx).message,
    ).toBe("Cancelled. Nothing was created.");
  });
});

describe("F-725 creationProblem", () => {
  const refused = new GithubError("repo-create-refused", "x");
  const choice = { owner: "acme", name: "pipe", private: true };
  const message = (mode: "token" | "studio", login: string | null) =>
    creationProblem(refused, choice, { mode, login }).message;

  it("F-725 IO-22: creationProblem words an organisation and a Studio from the choice and the account", () => {
    expect(message("token", "octo")).toContain("organisation");
    expect(message("token", "ACME")).not.toContain("organisation");
    expect(message("studio", null)).toContain("This Studio's token");
  });
});
