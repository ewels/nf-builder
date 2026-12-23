import { describe, expect, it } from "vitest";
import {
  accountView,
  OPENS_ACCOUNT,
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
  changes: ok(0),
  remote: null,
} as const;
const moved = { projectId: "p", sourceSha: SHA, head: "b".repeat(40) };
const rail = (over: object) => railGithubView({ ...base, ...over } as never);

describe("F-410 step 1 UX-63: the welcome header's account control", () => {
  it("F-410 UX-63: it reads Connect GitHub, the login, or Connected via Studio, opening the account dialog", () => {
    expect(accountView("none", null)).toEqual({
      label: "Connect GitHub",
      ariaLabel:
        "Connect GitHub: GitHub account (signed out). Opens the GitHub account dialog.",
    });
    expect(accountView("token", "octo")).toEqual({
      label: "octo",
      ariaLabel:
        "GitHub account (signed in as octo). Opens the GitHub account dialog.",
    });
    expect(accountView("studio", null)).toEqual({
      label: "Connected via Studio",
      ariaLabel:
        "Connected via Studio: GitHub account (using this Studio's token). Opens the GitHub account dialog.",
    });
  });

  it("F-410 UX-63 WCAG-2.5.3: its accessible name contains its visible text and ends with the dialog it opens", () => {
    for (const v of [
      accountView("none", null),
      accountView("token", "octo"),
      accountView("studio", null),
    ]) {
      expect(v.ariaLabel.includes(v.label)).toBe(true);
      expect(v.ariaLabel.endsWith(OPENS_ACCOUNT)).toBe(true);
    }
  });
});

describe("F-410 step 1 UX-63: the rail's GitHub item", () => {
  const states: [string, object, string, string, number | null][] = [
    [
      "no project",
      { projectId: null, source: null, changes: null },
      "account",
      "not linked",
      null,
    ],
    [
      "not linked",
      { source: null, changes: { kind: "not-linked" } },
      "account",
      "not linked",
      null,
    ],
    [
      "not linked, unread, in a Studio",
      { source: null, changes: null, mode: "studio" },
      "account",
      "not linked",
      null,
    ],
    [
      "not linked, signed out",
      { source: null, changes: null, mode: "none" },
      "account",
      "not linked",
      null,
    ],
    [
      "signed out, whatever the changes",
      { mode: "none", changes: ok(2), remote: moved },
      "signed-out",
      "signed out",
      null,
    ],
    ["not read yet", { changes: null }, "unknown", "checking changes", null],
    [
      "read as not linked",
      { changes: { kind: "not-linked" } },
      "unknown",
      "checking changes",
      null,
    ],
    [
      "no baseline",
      { changes: { kind: "no-baseline", source }, remote: moved },
      "no-baseline",
      "changes not checked yet",
      null,
    ],
    [
      "branch moved, over the count",
      { changes: ok(2), remote: moved },
      "moved",
      "branch moved",
      null,
    ],
    [
      "another project's head check",
      { changes: ok(2), remote: { ...moved, projectId: "q" } },
      "changes",
      "2 changes to push",
      2,
    ],
    [
      "a head check of an earlier source",
      { changes: ok(2), remote: { ...moved, sourceSha: "c".repeat(40) } },
      "changes",
      "2 changes to push",
      2,
    ],
    ["one change", { changes: ok(1) }, "changes", "1 change to push", 1],
    ["three changes", { changes: ok(3) }, "changes", "3 changes to push", 3],
    [
      "head unchanged",
      { remote: { ...moved, head: SHA } },
      "up-to-date",
      "up to date",
      null,
    ],
    ["no changes", {}, "up-to-date", "up to date", null],
  ];

  it("F-410 UX-63 F-719: every state, in order of precedence, with its count and a name that starts with GitHub", () => {
    for (const [name, over, state, stateText, count] of states)
      expect(rail(over), name).toEqual({
        state,
        stateText,
        count,
        ariaLabel: `GitHub, ${stateText}`,
      });
  });
});
