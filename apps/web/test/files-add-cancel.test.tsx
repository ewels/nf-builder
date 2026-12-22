// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilesPanel } from "../src/files/files-panel";
import { filesStore } from "../src/files/files-store";

// the zip is never read to the end: the panel leaves while it is being read
const stageZip = vi.hoisted(() => vi.fn(() => new Promise<never>(() => {})));
vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ stageZip, discardImport: async () => {} }),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
  filesStore.setState({ status: "none", notice: null });
});

/** Mounts the panel, chooses big.zip, runs `during`, then leaves the panel. */
async function leaveWhileReading(during: () => void = () => {}) {
  filesStore.setState({ status: "ready", notice: null });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<FilesPanel />));
  const input = host.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, "files", {
    value: [new File(["x"], "big.zip")],
  });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(filesStore.getState().notice?.text).toBe("Reading big.zip…");
  act(during);
  await act(async () => root.unmount());
}

describe("F-719 F-210 leaving the Files view during an add", () => {
  it("F-719 F-210 UX-16: a dropped add takes its Reading notice with it", async () => {
    await leaveWhileReading();
    expect(filesStore.getState().notice).toBeNull();
  });

  it("F-719 F-210 UX-16: a notice that isn't the add's stays", async () => {
    const other = { tone: "status", text: "Created a.txt." } as const;
    await leaveWhileReading(() => filesStore.getState().notify(other));
    expect(filesStore.getState().notice).toEqual(other);
  });
});
