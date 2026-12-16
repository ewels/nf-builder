import type { ChangeList } from "@nf-builder/sources";
import { describe, expect, it } from "vitest";
import {
  defaultCommitMessage,
  joinCommitMessage,
  splitCommitMessage,
} from "../src/github/commit-message";

const list = (over: Partial<ChangeList>): ChangeList => ({
  added: [],
  modified: [],
  deleted: [],
  managed: [],
  ...over,
});

describe("F-409 default commit message", () => {
  it("F-409 UX-63: one added, modified or deleted file gives a one-line message", () => {
    expect(defaultCommitMessage(list({ added: ["docs/usage.md"] }))).toBe(
      "Add docs/usage.md",
    );
    expect(defaultCommitMessage(list({ modified: ["main.nf"] }))).toBe(
      "Update main.nf",
    );
    expect(defaultCommitMessage(list({ deleted: ["old.nf"] }))).toBe(
      "Delete old.nf",
    );
  });

  it("F-409 UX-63: several files give a subject and a list per group", () => {
    expect(
      defaultCommitMessage(
        list({
          added: ["a.nf", "b.nf"],
          modified: ["main.nf"],
          deleted: ["c"],
        }),
      ),
    ).toBe(
      "Update 4 files\n\nAdded: a.nf, b.nf\nModified: main.nf\nDeleted: c",
    );
  });

  it("F-409 UX-63: a group is capped at 20 paths then says how many more", () => {
    const added = Array.from({ length: 23 }, (_, i) => `f${i}.txt`);
    const text = defaultCommitMessage(list({ added }));
    expect(text.split("\n")[0]).toBe("Update 23 files");
    expect(text).toContain("f19.txt and 3 more");
    expect(text).not.toContain("f20.txt");
  });

  it("F-409 UX-63 ADR-0118: layout changes are named as canvas positions and a layout-only push still has a message", () => {
    expect(
      defaultCommitMessage(
        list({
          managed: [{ path: ".nf-builder/layout.json", change: "added" }],
        }),
      ),
    ).toBe("Update canvas layout");
    expect(
      defaultCommitMessage(
        list({
          modified: ["main.nf"],
          managed: [{ path: ".nf-builder/layout.json", change: "modified" }],
        }),
      ),
    ).toBe("Update main.nf\n\nLayout: canvas positions");
  });
});

describe("F-409 commit message fields", () => {
  it("F-409 UX-63: the default message splits into the subject line and the description after the blank line", () => {
    const text = defaultCommitMessage(
      list({
        added: ["a.nf"],
        modified: ["b.nf"],
        managed: [{ path: "l", change: "modified" }],
      }),
    );
    const { subject, description } = splitCommitMessage(text);
    expect(subject).toBe("Update 2 files");
    expect(description).toBe(
      "Added: a.nf\nModified: b.nf\nLayout: canvas positions",
    );
    expect(splitCommitMessage("Update main.nf")).toEqual({
      subject: "Update main.nf",
      description: "",
    });
  });

  it("F-409 UX-63: joining gives the trimmed subject alone, or subject, a blank line and the trimmed description", () => {
    expect(joinCommitMessage(" Fix it ", "")).toBe("Fix it");
    expect(joinCommitMessage("Fix it", " \n  ")).toBe("Fix it");
    expect(joinCommitMessage("Fix it", "\n\nMore.\nTwice. \n")).toBe(
      "Fix it\n\nMore.\nTwice.",
    );
    // indentation on the first content line survives (a list, a code block)
    expect(joinCommitMessage("Fix it", " \n    indented\n  - item  \n\n")).toBe(
      "Fix it\n\n    indented\n  - item",
    );
    const text = defaultCommitMessage(list({ added: ["a.nf", "b.nf"] }));
    const { subject, description } = splitCommitMessage(text);
    expect(joinCommitMessage(subject, description)).toBe(text);
  });
});
