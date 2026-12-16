// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { githubAccount } from "../src/github/account-store";
import {
  type GithubImportView,
  useGithubImport,
} from "../src/import/use-github-import";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SHA = "955c892d80927cee633765e6e390f9cc6b7235c9";
const tree = {
  sha: SHA,
  truncated: false,
  tree: [{ path: "main.nf", mode: "100644", type: "blob", sha: "a", size: 1 }],
};

let view: GithubImportView | undefined;
function Probe() {
  view = useGithubImport();
  return null;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("F-402 import and the account", () => {
  it("F-402 IO-10: after the account identity changes, Review lists again with the new client instead of reusing the listing", async () => {
    const seen: { url: string; auth: string | undefined }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      seen.push({ url, auth: headers.Authorization });
      if (url.endsWith("/user")) return Response.json({ login: "octocat" });
      if (url.includes("/commits/")) return new Response(SHA);
      return Response.json(tree);
    });
    view = undefined;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<Probe />));
    const current = () => view as GithubImportView;
    await act(async () => current().setRepo("o/n"));
    await act(async () => current().review());
    expect(current().state.status).toBe("ready");
    const listCalls = () => seen.filter((c) => !c.url.endsWith("/user"));
    expect(listCalls()).toHaveLength(2);
    // the same repository again reuses the listing
    await act(async () => current().review());
    expect(listCalls()).toHaveLength(2);

    await act(async () => {
      await githubAccount().getState().signIn("github_pat_F402_unit", false);
    });
    expect(current().state.status).toBe("idle");
    await act(async () => current().review());
    expect(current().state.status).toBe("ready");
    expect(listCalls()).toHaveLength(4);
    expect(listCalls().at(-1)?.auth).toBe("Bearer github_pat_F402_unit");
    act(() => root.unmount());
  });
});
