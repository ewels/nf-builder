import { describe, expect, it } from "vitest";
import {
  clearDrafts,
  draftCount,
  forgetDrafts,
  markDraft,
  subscribeDrafts,
} from "../src/code/draft-registry";
import { confirmLeave, hasUnsavedWork } from "../src/shell/unsaved";

const save = (status: "saved" | "saving" | "failed") => ({
  status,
  error: null,
});

describe("IO-01 unsaved work", () => {
  it("IO-01: nothing is unsaved when the project is saved and no draft is held", () => {
    expect(
      hasUnsavedWork({ hasProject: true, save: save("saved"), drafts: 0 }),
    ).toBe(false);
  });

  it("F-725 IO-01: creating a repository, or one not linked yet, asks before leaving", () => {
    for (const hasProject of [true, false])
      expect(
        hasUnsavedWork({
          hasProject,
          save: save("saved"),
          drafts: 0,
          linking: true,
        }),
      ).toBe(true);
  });

  it("F-722 IO-01: a running push asks before leaving, with or without an open project", () => {
    for (const hasProject of [true, false])
      expect(
        hasUnsavedWork({
          hasProject,
          save: save("saved"),
          drafts: 0,
          pushing: true,
        }),
      ).toBe(true);
  });

  it("IO-01: a save pending or in flight, or a failed save, is unsaved work", () => {
    for (const status of ["saving", "failed"] as const)
      expect(
        hasUnsavedWork({ hasProject: true, save: save(status), drafts: 0 }),
      ).toBe(true);
  });

  it("IO-01: a draft that isn't in the project is unsaved work, with or without a save in flight", () => {
    expect(
      hasUnsavedWork({ hasProject: true, save: save("saved"), drafts: 1 }),
    ).toBe(true);
  });

  it("F-410 step 3 IO-01 ADR-0114: unpushed changes of a saved project are unsaved work; none are not", () => {
    const input = { hasProject: true, save: save("saved"), drafts: 0 };
    expect(hasUnsavedWork({ ...input, unpushed: 2 })).toBe(true);
    expect(hasUnsavedWork({ ...input, unpushed: 0 })).toBe(false);
    expect(hasUnsavedWork(input)).toBe(false);
    expect(hasUnsavedWork({ ...input, hasProject: false, unpushed: 2 })).toBe(
      false,
    );
  });

  it("IO-01: with no project open the save state alone says nothing", () => {
    expect(
      hasUnsavedWork({ hasProject: false, save: save("saving"), drafts: 0 }),
    ).toBe(false);
  });

  it("IO-01: the leave handler asks the browser to confirm", () => {
    let prevented = false;
    const event = {
      preventDefault: () => {
        prevented = true;
      },
      returnValue: "x",
    } as unknown as BeforeUnloadEvent;
    confirmLeave(event);
    expect(prevented).toBe(true);
    expect(event.returnValue).toBe("");
  });

  it("IO-01: the draft registry counts paths, notifies on a change in count and clears", () => {
    let calls = 0;
    const off = subscribeDrafts(() => calls++);
    markDraft("a.nf", true);
    markDraft("a.nf", true);
    markDraft("b.nf", true);
    expect(draftCount()).toBe(2);
    markDraft("a.nf", false);
    expect(draftCount()).toBe(1);
    clearDrafts();
    expect(draftCount()).toBe(0);
    expect(calls).toBe(4);
    off();
  });

  it("IO-01: a deleted or renamed file's draft, or a folder's, is forgotten so the guard goes off", () => {
    clearDrafts();
    markDraft("modules/a.nf", true);
    markDraft("modules/b.nf", true);
    markDraft("modules2/c.nf", true);
    markDraft("main.nf", true);
    forgetDrafts("main.nf");
    expect(draftCount()).toBe(3);
    forgetDrafts("modules");
    expect(draftCount()).toBe(1);
    forgetDrafts("modules2/c.nf");
    expect(draftCount()).toBe(0);
  });
});
