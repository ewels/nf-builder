import { GithubError, type GithubErrorKind } from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import {
  importErrorMessage,
  importErrorView,
  repoUrl,
} from "../src/import/messages";

const ctx = { repo: "nf-core/fetchngs", ref: "1.99.0" };
const msg = (e: unknown, over: Partial<typeof ctx> = {}) =>
  importErrorMessage(e, { ...ctx, ...over });
const kind = (k: GithubErrorKind, text = "x", detail = {}) =>
  new GithubError(k, text, detail);

describe("F-401 import messages", () => {
  it("F-401 IO-14: each error kind has its message", () => {
    expect(msg(kind("invalid-input", "invalid"))).toBe(
      "Enter a repository as owner/name or a github.com address.",
    );
    expect(msg(kind("invalid-input", "not-github"))).toBe(
      "Only github.com repositories can be imported.",
    );
    expect(msg(kind("not-found"))).toBe(
      "nf-core/fetchngs wasn't found on GitHub. Check the name, or sign in if it's private.",
    );
    expect(msg(kind("no-such-ref"))).toBe(
      "nf-core/fetchngs has no branch, tag or commit called 1.99.0.",
    );
    expect(msg(kind("empty"))).toBe("nf-core/fetchngs is an empty repository.");
    expect(msg(kind("refused", "x", { retryAfterSeconds: 30 }))).toBe(
      "GitHub refused the request for now. Try again in 30 seconds.",
    );
    expect(msg(kind("refused"))).toBe(
      "GitHub refused the request for now. Try again in a minute.",
    );
    expect(msg(kind("rate-limited", "x", { host: "raw", status: 429 }))).toBe(
      "GitHub is limiting downloads right now. Nothing was imported. Try again in a few minutes.",
    );
    expect(msg(kind("truncated"))).toBe(
      "nf-core/fetchngs has too many files for GitHub to list in one request, so it can't be imported.",
    );
    expect(msg(kind("network"))).toBe(
      "Couldn't reach GitHub. Check your connection and try again.",
    );
    expect(
      msg(
        kind("download", "x", { host: "raw", status: 404, path: "docs/a.md" }),
      ),
    ).toBe(
      "Couldn't download docs/a.md from GitHub (HTTP 404). Nothing was imported.",
    );
    expect(msg(kind("incomplete", "x", { path: "docs/a.md" }))).toBe(
      "docs/a.md didn't download completely. Nothing was imported.",
    );
    expect(msg(kind("aborted"))).toBe(
      "Import cancelled. Nothing was imported.",
    );
    expect(msg(new Error("boom"))).toBe("boom");
  });

  it("F-401 IO-14: the rate-limit message gives the reset time in local time", () => {
    const resetAt = Date.UTC(2026, 10, 28, 14, 5, 0);
    const text = msg(kind("rate-limited", "x", { resetAt }));
    const local = new Date(resetAt).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(text).toBe(
      `GitHub's limit of 60 requests an hour without signing in is used up for this network. Try again after ${local}.`,
    );
    expect(msg(kind("rate-limited"))).toContain("Try again in a few minutes.");
  });
});

describe("F-402 import messages with an account", () => {
  const view = (e: unknown) => importErrorView(e, ctx);
  it("F-402 IO-10 IO-14: not found suggests signing in when signed out and the token's access when signed in; unauthorized says the token was refused and offers sign-in; an authenticated rate limit doesn't mention 60 requests", () => {
    const signedIn = kind("not-found", "x", { authenticated: true });
    expect(view(signedIn).message).toBe(
      "nf-core/fetchngs wasn't found, or your token can't read it. Check the name and the token's repository access.",
    );
    expect(view(signedIn).actions).toEqual(["change-repo", "open-on-github"]);
    const refused = view(kind("unauthorized", "x", { status: 401 }));
    expect(refused).toEqual({
      title: "GitHub didn't accept the token",
      message:
        "Your GitHub token is invalid, expired or revoked. Nothing was imported. Sign in again with a new token.",
      actions: ["sign-in"],
    });
    const limited = kind("rate-limited", "x", {
      resetAt: Date.UTC(2026, 10, 28, 14, 5, 0),
      authenticated: true,
    });
    expect(msg(limited)).not.toContain("60 requests");
    expect(msg(limited)).toContain("limit");
    expect(msg(limited)).toContain("Try again after");
    expect(msg(kind("rate-limited", "x", { authenticated: true }))).toContain(
      "Try again in a few minutes.",
    );
  });
});

describe("F-319 import error actions", () => {
  const actions = (e: unknown) => importErrorView(e, ctx).actions;
  it("F-319 UX-61 IO-14: each GitHub error kind maps to its actions", () => {
    for (const k of [
      "network",
      "rate-limited",
      "refused",
      "download",
      "incomplete",
    ] as const)
      expect(actions(kind(k)), k).toEqual(["retry"]);
    expect(actions(kind("not-found"))).toEqual([
      "change-repo",
      "sign-in",
      "open-on-github",
    ]);
    expect(actions(kind("no-such-ref"))).toEqual([
      "open-on-github",
      "change-ref",
    ]);
    // an ignore list can't fix a tree GitHub cut off while listing
    expect(actions(kind("truncated"))).toEqual([]);
    // an unknown answer, or an error that isn't GitHub's, can be reported
    expect(actions(kind("unknown" as never))).toEqual(["report"]);
    expect(actions(new Error("boom"))).toEqual(["report"]);
    // nothing to do about these
    for (const k of ["invalid-input", "empty", "aborted", "truncated"] as const)
      expect(actions(kind(k)), k).toEqual([]);
  });

  it("F-714 step 4 UX-61 IO-14: not-found has the title Repository not found and the actions change-repo and open-on-github; no-such-ref keeps change-ref", () => {
    const view = (e: unknown) => importErrorView(e, ctx);
    expect(view(kind("not-found"))).toMatchObject({
      title: "Repository not found",
      actions: ["change-repo", "sign-in", "open-on-github"],
    });
    expect(view(kind("no-such-ref"))).toMatchObject({
      title: "Branch, tag or commit not found",
      actions: ["open-on-github", "change-ref"],
    });
    const titles: [GithubErrorKind, string][] = [
      ["network", "Couldn't reach GitHub"],
      ["rate-limited", "GitHub is limiting requests"],
      ["refused", "GitHub is limiting requests"],
      ["empty", "Empty repository"],
      ["truncated", "Repository too large"],
      ["download", "Download failed"],
      ["incomplete", "Download failed"],
      ["aborted", "Import cancelled"],
      ["invalid-input", "Check the repository"],
    ];
    for (const [k, title] of titles) expect(view(kind(k)).title, k).toBe(title);
    expect(view(kind("unknown" as never)).title).toBe("Import failed");
    expect(view(new Error("boom")).title).toBe("Import failed");
  });

  it("F-319 UX-61: the view carries the same message as importErrorMessage", () => {
    const e = kind("not-found");
    expect(importErrorView(e, ctx).message).toBe(importErrorMessage(e, ctx));
  });

  it("F-319 UX-61 IO-40: Open on GitHub links the repository only when it is a plain owner/name", () => {
    expect(repoUrl("nf-core/fetchngs")).toBe(
      "https://github.com/nf-core/fetchngs",
    );
    expect(repoUrl("not a repo")).toBeNull();
    expect(repoUrl("a/b/c")).toBeNull();
  });
});
