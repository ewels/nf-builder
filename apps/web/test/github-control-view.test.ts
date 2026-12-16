import { describe, expect, it } from "vitest";
import { controlView } from "../src/github/control-view";
import type { ChangeList, GithubSource } from "../src/workspace/types";

const SHA = "a".repeat(40);
const source: GithubSource = {
  kind: "github",
  repo: "o/n",
  ref: "main",
  sha: SHA,
  importedAt: 1,
} as GithubSource;
const none: ChangeList = { added: [], modified: [], deleted: [], managed: [] };
const ok = (count: number) =>
  ({
    kind: "ok",
    source,
    changes: { ...none, modified: Array(count).fill("main.nf") },
    baselineShas: {},
    count,
  }) as const;
const base = {
  projectId: "p",
  source,
  mode: "token",
  login: "octo",
  changes: ok(0),
  remote: null,
} as const;

describe("F-410 step 1 UX-63: controlView", () => {
  it("F-410 UX-63: no project and a project that isn't linked keep the account button; the latter says so", () => {
    const a = controlView({
      ...base,
      projectId: null,
      source: null,
      changes: null,
    });
    expect(a.action).toBe("account");
    const b = controlView({
      ...base,
      source: null,
      changes: { kind: "not-linked" },
    });
    expect(b.action).toBe("account");
    expect(b.label).toBe("Not linked");
    expect(b.ariaLabel.toLowerCase()).toContain(b.label.toLowerCase());
    expect(b.ariaLabel).toContain("This project isn't linked");
    expect(b.ariaLabel.startsWith("GitHub account")).toBe(true);
  });

  it("F-410 UX-63: signed out, check changes, branch moved, N changes and up to date, in that precedence", () => {
    expect(controlView({ ...base, mode: "none", login: null }).label).toBe(
      "Signed out",
    );
    expect(
      controlView({ ...base, changes: { kind: "no-baseline", source } }).label,
    ).toBe("Check changes");
    const moved = {
      projectId: "p",
      sourceSha: SHA,
      head: "b".repeat(40),
    };
    const withId = base;
    expect(
      controlView({ ...withId, changes: ok(2), remote: moved }).label,
    ).toBe("Branch moved");
    expect(
      controlView({
        ...withId,
        changes: ok(2),
        remote: { ...moved, projectId: "q" },
      }).label,
    ).toBe("2 changes");
    expect(
      controlView({
        ...withId,
        changes: ok(2),
        remote: { ...moved, sourceSha: "c".repeat(40) },
      }).label,
    ).toBe("2 changes");
    expect(controlView({ ...withId, changes: ok(1) }).label).toBe("1 change");
    expect(
      controlView({ ...withId, remote: { ...moved, head: SHA } }).label,
    ).toBe("Up to date");
    const v = controlView({ ...withId, changes: ok(3) });
    expect(v.action).toBe("push");
    expect(v.ariaLabel).toBe("GitHub: o/n, 3 changes. Open Commit and push.");
  });

  it("F-410 UX-63: a linked project whose changes aren't read yet doesn't claim Up to date", () => {
    expect(controlView({ ...base, changes: null }).label).toBe("GitHub");
  });
});
