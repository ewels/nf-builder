import { describe, expect, it } from "vitest";
import {
  controlView,
  OPENS_ACCOUNT,
  OPENS_PUSH,
  railGithubView,
} from "../src/github/control-view";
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
  it("F-410 UX-63: no project reads Connect GitHub, the login, or Connected via Studio; a project that isn't linked reads Not linked when signed in or in a Studio and Connect GitHub when signed out, opening the account dialog", () => {
    const none = {
      ...base,
      projectId: null,
      source: null,
      changes: null,
    } as const;
    const a = controlView({ ...none, mode: "none", login: null });
    expect(a.action).toBe("account");
    expect(a.label).toBe("Connect GitHub");
    expect(a.ariaLabel).toBe(
      "Connect GitHub: GitHub account (signed out). Opens the GitHub account dialog.",
    );
    expect(controlView(none).label).toBe("octo");
    const studio = controlView({ ...none, mode: "studio", login: null });
    expect(studio.label).toBe("Connected via Studio");
    expect(studio.ariaLabel).toBe(
      "Connected via Studio: GitHub account (using this Studio's token). Opens the GitHub account dialog.",
    );
    const b = controlView({
      ...base,
      source: null,
      changes: { kind: "not-linked" },
    });
    expect(b.action).toBe("account");
    expect(b.state).toBe("not-linked");
    expect(b.label).toBe("Not linked");
    expect(b.ariaLabel).toBe(
      "Not linked: this project isn't linked to a GitHub repository. GitHub account (signed in as octo). Opens the GitHub account dialog.",
    );
    const d = controlView({
      ...base,
      source: null,
      changes: null,
      mode: "studio",
      login: null,
    });
    expect(d.state).toBe("not-linked");
    expect(d.label).toBe("Not linked");
    expect(d.ariaLabel).toBe(
      "Not linked: this project isn't linked to a GitHub repository. GitHub account (using this Studio's token). Opens the GitHub account dialog.",
    );
    const c = controlView({
      ...base,
      source: null,
      changes: null,
      mode: "none",
      login: null,
    });
    expect(c.label).toBe("Connect GitHub");
    expect(c.ariaLabel).toBe(
      "Connect GitHub: GitHub account (signed out). This project isn't linked to a GitHub repository. Opens the GitHub account dialog.",
    );
  });

  it("F-410 UX-63: signed out, check changes, branch moved, N changes and up to date read Sync · …, in that precedence", () => {
    expect(controlView({ ...base, mode: "none", login: null }).label).toBe(
      "Sync · signed out",
    );
    expect(
      controlView({ ...base, changes: { kind: "no-baseline", source } }).label,
    ).toBe("Sync · check changes");
    const moved = {
      projectId: "p",
      sourceSha: SHA,
      head: "b".repeat(40),
    };
    const withId = base;
    expect(
      controlView({ ...withId, changes: ok(2), remote: moved }).label,
    ).toBe("Sync · branch moved");
    expect(
      controlView({
        ...withId,
        changes: ok(2),
        remote: { ...moved, projectId: "q" },
      }).label,
    ).toBe("Sync · 2 changes");
    expect(
      controlView({
        ...withId,
        changes: ok(2),
        remote: { ...moved, sourceSha: "c".repeat(40) },
      }).label,
    ).toBe("Sync · 2 changes");
    expect(controlView({ ...withId, changes: ok(1) }).label).toBe(
      "Sync · 1 change",
    );
    expect(
      controlView({ ...withId, remote: { ...moved, head: SHA } }).label,
    ).toBe("Sync · up to date");
    const v = controlView({ ...withId, changes: ok(3) });
    expect(v.action).toBe("push");
    expect(v.ariaLabel).toBe(
      "Sync · 3 changes: GitHub repository o/n. Opens Commit and push.",
    );
    // the rail's item says the same states, in the same precedence (F-719)
    const rail = (over: object) =>
      railGithubView({ ...withId, ...over } as never).ariaLabel;
    expect(rail({ mode: "none", login: null })).toBe("GitHub, signed out");
    expect(rail({ changes: { kind: "no-baseline", source } })).toBe(
      "GitHub, changes not checked yet",
    );
    expect(rail({ changes: ok(2), remote: moved })).toBe(
      "GitHub, branch moved",
    );
    expect(rail({ changes: ok(2), remote: { ...moved, projectId: "q" } })).toBe(
      "GitHub, 2 changes to push",
    );
    expect(rail({ changes: ok(1) })).toBe("GitHub, 1 change to push");
    expect(rail({ remote: { ...moved, head: SHA } })).toBe(
      "GitHub, up to date",
    );
    expect(rail({ changes: null })).toBe("GitHub, checking changes");
  });

  it("F-410 UX-63: a linked project whose changes aren't read yet reads Sync, not Sync · up to date", () => {
    const v = controlView({ ...base, changes: null });
    expect(v.label).toBe("Sync");
    expect(v.ariaLabel).toBe(
      "Sync: GitHub repository o/n, checking changes. Opens Commit and push.",
    );
  });

  it("F-410 UX-63 WCAG-2.5.3: every state's accessible name contains its visible text, names the repository when linked and ends with the dialog it opens", () => {
    const moved = { projectId: "p", sourceSha: SHA, head: "b".repeat(40) };
    const views = [
      controlView({ ...base, projectId: null, source: null, changes: null }),
      controlView({
        ...base,
        projectId: null,
        source: null,
        changes: null,
        login: null,
        mode: "none",
      }),
      controlView({
        ...base,
        projectId: null,
        source: null,
        changes: null,
        login: null,
        mode: "studio",
      }),
      controlView({ ...base, source: null, changes: { kind: "not-linked" } }),
    ];
    for (const v of views) {
      expect(v.ariaLabel.includes(v.label)).toBe(true);
      expect(v.ariaLabel.endsWith(OPENS_ACCOUNT)).toBe(true);
    }
    const linked = [
      controlView({ ...base, mode: "none", login: null }),
      controlView({ ...base, changes: null }),
      controlView({ ...base, changes: { kind: "no-baseline", source } }),
      controlView({ ...base, changes: ok(2), remote: moved }),
      controlView({ ...base, changes: ok(1) }),
      controlView({ ...base, changes: ok(3) }),
      controlView({ ...base }),
    ];
    for (const v of linked) {
      expect(v.ariaLabel.includes(v.label)).toBe(true);
      expect(v.ariaLabel.endsWith(OPENS_PUSH)).toBe(true);
      expect(v.ariaLabel.includes("o/n")).toBe(true);
    }
  });
});
