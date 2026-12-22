import { afterEach, describe, expect, it } from "vitest";
import { readOnlyStore } from "../src/read-only/read-only-store";
import {
  currentPage,
  onWorkflowPage,
  pageStore,
  showWorkflow,
} from "../src/shell/page-store";

afterEach(() => {
  readOnlyStore.setState({ readOnly: false });
  pageStore.getState().reset();
});

describe("page store", () => {
  it("F-719 step 1 ADR-0131: opening a page makes it current and asks for focus once", () => {
    expect(currentPage()).toBe("workflow");
    pageStore.getState().open("workflow");
    expect(pageStore.getState().focusPending).toBe(false);
    pageStore.getState().open("settings");
    expect(currentPage()).toBe("settings");
    expect(onWorkflowPage()).toBe(false);
    expect(pageStore.getState().focusPending).toBe(true);
    pageStore.getState().clearFocus();
    // opening the current page again is a no-op
    pageStore.getState().open("settings");
    expect(pageStore.getState().focusPending).toBe(false);
    showWorkflow();
    expect(currentPage()).toBe("workflow");
    expect(onWorkflowPage()).toBe(true);
    pageStore.getState().open("params");
    pageStore.getState().reset();
    expect(currentPage()).toBe("workflow");
    expect(pageStore.getState().focusPending).toBe(false);
  });

  it("F-719 step 5 UX-04: read-only reports Workflow and widening restores the page", () => {
    pageStore.getState().open("config");
    readOnlyStore.setState({ readOnly: true });
    expect(currentPage()).toBe("workflow");
    expect(onWorkflowPage()).toBe(true);
    readOnlyStore.setState({ readOnly: false });
    expect(currentPage()).toBe("config");
  });
});
