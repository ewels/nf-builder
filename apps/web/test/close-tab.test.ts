import { describe, expect, it, vi } from "vitest";
import { closeTabOrProject } from "../src/shell/close-tab";

function deps(over: { tabs?: number; readOnly?: boolean } = {}) {
  let tabs = over.tabs ?? 1;
  const calls: string[] = [];
  return {
    calls,
    deps: {
      closeTab: vi.fn(async (id: string) => {
        calls.push(`closeTab:${id}`);
        tabs -= 1;
      }),
      openTabs: () => tabs,
      closeProject: vi.fn(async () => {
        calls.push("closeProject");
      }),
      readOnly: () => over.readOnly ?? false,
    },
  };
}

describe("F-714 closing tabs", () => {
  it("F-714 step 2 UX-20: closing the last tab closes the project; closing another tab keeps it; read-only never closes the project", async () => {
    const last = deps({ tabs: 1 });
    expect(await closeTabOrProject("main.nf#", last.deps)).toBe("project");
    expect(last.calls).toEqual(["closeTab:main.nf#", "closeProject"]);

    const several = deps({ tabs: 2 });
    expect(await closeTabOrProject("a.nf#A", several.deps)).toBe("tab");
    expect(several.calls).toEqual(["closeTab:a.nf#A"]);
    expect(several.deps.closeProject).not.toHaveBeenCalled();

    const readOnly = deps({ tabs: 1, readOnly: true });
    expect(await closeTabOrProject("main.nf#", readOnly.deps)).toBe("tab");
    expect(readOnly.deps.closeProject).not.toHaveBeenCalled();
  });
});
