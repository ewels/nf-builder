import type { FetchLike } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";
import { createGithubAccountStore } from "../src/github/account-store";
import type { Settings } from "../src/workspace/settings";
import type { WorkspaceApi } from "../src/workspace/types";

const TOKEN = "github_pat_F402_unit_fake_token";
const SHA = "955c892d80927cee633765e6e390f9cc6b7235c9";

interface Call {
  url: string;
  init: RequestInit;
}

function setup(
  over: {
    user?: () => Response | Promise<Response>;
    saved?: Settings["github.account"] | null;
    writeFails?: boolean;
    runtime?: Parameters<typeof createGithubAccountStore>[0]["runtime"];
  } = {},
) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/user"))
      return over.user?.() ?? Response.json({ login: "octocat" });
    return new Response(SHA);
  };
  const written: unknown[] = [];
  const deleted: string[] = [];
  const workspace = {
    readSetting: vi.fn(async () => over.saved ?? null),
    writeSetting: vi.fn(async (_key: string, value: unknown) => {
      if (over.writeFails) throw new Error("Storage is full.");
      written.push(value);
    }),
    deleteSetting: vi.fn(async (key: string) => {
      deleted.push(key);
    }),
  } as unknown as WorkspaceApi;
  const make = () =>
    createGithubAccountStore({
      workspace: () => workspace,
      fetch,
      runtime: over.runtime,
    });
  return { calls, written, deleted, workspace, make, store: make() };
}

const headersOf = (c: Call) => c.init.headers as Record<string, string>;

describe("F-402 GitHub account store", () => {
  it("F-402 IO-15 UX-63: signIn calls GET /user once with the Bearer header, sets mode token and the login, and no state snapshot contains the token", async () => {
    const { store, calls } = setup();
    await store.getState().signIn(`  ${TOKEN}\n`, false);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.github.com/user");
    expect(headersOf(calls[0] as Call).Authorization).toBe(`Bearer ${TOKEN}`);
    const s = store.getState();
    expect(s.mode).toBe("token");
    expect(s.login).toBe("octocat");
    expect(JSON.stringify(s)).not.toContain(TOKEN);
    expect(JSON.stringify(Object.entries(s))).not.toContain(TOKEN);
  });

  it("F-402 step 2 IO-15: without remember nothing is written, and a new store (a reload) starts signed out", async () => {
    const { store, make, workspace } = setup();
    await store.getState().signIn(TOKEN, false);
    expect(workspace.writeSetting).not.toHaveBeenCalled();
    const reloaded = make();
    await reloaded.getState().start();
    expect(reloaded.getState()).toMatchObject({
      started: true,
      mode: "none",
      login: null,
    });
  });

  it("F-402 step 2 IO-15: with remember writeSetting gets {token, login}; a new store starts signed in from readSetting with no fetch", async () => {
    const first = setup();
    await first.store.getState().signIn(TOKEN, true);
    expect(first.written).toEqual([{ token: TOKEN, login: "octocat" }]);
    expect(first.store.getState().remembered).toBe(true);

    const second = setup({ saved: { token: TOKEN, login: "octocat" } });
    await second.store.getState().start();
    expect(second.calls).toHaveLength(0);
    expect(second.store.getState()).toMatchObject({
      mode: "token",
      login: "octocat",
      remembered: true,
    });
    await second.store
      .getState()
      .client()
      .resolveRef({ owner: "o", name: "n" }, null);
    expect(headersOf(second.calls[0] as Call).Authorization).toBe(
      `Bearer ${TOKEN}`,
    );
  });

  it("F-402 IO-15: signOut forgets the token and calls deleteSetting; client() is then anonymous and raw", async () => {
    const { store, calls, deleted } = setup();
    await store.getState().signIn(TOKEN, true);
    expect(store.getState().client().authenticated).toBe(true);
    await store.getState().signOut();
    expect(deleted).toEqual(["github.account"]);
    expect(store.getState()).toMatchObject({
      mode: "none",
      login: null,
      remembered: false,
    });
    const client = store.getState().client();
    expect(client.authenticated).toBe(false);
    calls.length = 0;
    await client.resolveRef({ owner: "o", name: "n" }, null);
    expect(headersOf(calls[0] as Call)).toEqual({
      Accept: "application/vnd.github.sha",
    });
  });

  it("F-402 step 2 IO-15: signOut keeps showing the sign-in until the remembered token is deleted, so a reload straight after can't restore it", async () => {
    const { store, workspace } = setup();
    await store.getState().signIn(TOKEN, true);
    let finish: () => void = () => {};
    vi.mocked(workspace.deleteSetting).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const out = store.getState().signOut();
    await Promise.resolve();
    expect(store.getState().login).toBe("octocat");
    expect(store.getState().client().authenticated).toBe(false);
    finish();
    await out;
    expect(store.getState()).toMatchObject({ mode: "none", login: null });
  });

  it("F-402 QA-33 ADR-0114: a 401, a network failure and malformed text reject with messages that exclude the token, and nothing is written", async () => {
    const bad = setup({
      user: () =>
        Response.json({ message: "Bad credentials" }, { status: 401 }),
    });
    const down = setup({
      user: () => {
        throw new TypeError(`Failed to fetch with ${TOKEN}`);
      },
    });
    const messages: string[] = [];
    for (const [s, text] of [
      [bad, TOKEN],
      [down, TOKEN],
      [bad, `${TOKEN} extra`],
      [bad, ""],
      [bad, `${TOKEN}é`],
    ] as const) {
      const error = await s.store
        .getState()
        .signIn(text, true)
        .then(
          () => null,
          (e: unknown) => e as Error,
        );
      expect(error).toBeInstanceOf(Error);
      messages.push((error as Error).message);
      expect(
        `${(error as Error).message}${(error as Error).stack}`,
      ).not.toContain(TOKEN);
    }
    expect(messages[0]).toContain("didn't accept");
    expect(messages[1]).toContain("Couldn't reach GitHub");
    expect(bad.written).toEqual([]);
    expect(down.written).toEqual([]);
    expect(bad.store.getState().mode).toBe("none");
    expect(JSON.stringify(bad.store.getState())).not.toContain(TOKEN);
  });

  it("F-402 IO-15: a failed writeSetting keeps the in-memory sign-in and sets rememberFailed", async () => {
    const { store } = setup({ writeFails: true });
    await store.getState().signIn(TOKEN, true);
    expect(store.getState()).toMatchObject({
      mode: "token",
      login: "octocat",
      remembered: false,
      rememberFailed: "Storage is full.",
    });
    expect(store.getState().client().authenticated).toBe(true);
  });

  it("F-402 ADR-0115: a studio runtime gives mode studio and a client on its bases with no Authorization header, blobs contents and credentials same-origin", async () => {
    const { store, calls, workspace } = setup({
      runtime: async () => ({
        bases: { api: "/github/api", raw: "/github/raw" },
        tokenAvailable: true,
      }),
    });
    await store.getState().start();
    expect(workspace.readSetting).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({
      mode: "studio",
    });
    const client = store.getState().client();
    expect(client.authenticated).toBe(true);
    await client.resolveRef({ owner: "o", name: "n" }, null);
    expect(calls[0]?.url.startsWith("/github/api/")).toBe(true);
    expect(headersOf(calls[0] as Call).Authorization).toBeUndefined();
    expect(calls[0]?.init.credentials).toBe("same-origin");
    // contents come from the API's blobs, never the raw base
    calls.length = 0;
    const sha = "a".repeat(40);
    await client.download(
      { owner: "o", name: "n" },
      SHA,
      [{ path: "main.nf", size: SHA.length, sha }],
      {},
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/github/api/repos/o/n/git/blobs/${sha}`);
    await expect(store.getState().signIn(TOKEN, false)).rejects.toThrow(
      /Studio/,
    );
  });

  it("F-412 ADR-0116: a Studio without a token behaves as Pages: mode none, direct GitHub requests, a pasted token works, and the dialog gets the hint", async () => {
    const { store, calls } = setup({
      runtime: async () => ({
        bases: { api: "/github/api", raw: "/github/raw" },
        tokenAvailable: false,
      }),
    });
    await store.getState().start();
    expect(store.getState()).toMatchObject({
      mode: "none",
      studioHint: true,
    });
    await store.getState().signIn(TOKEN, false);
    expect(calls[0]?.url).toBe("https://api.github.com/user");
    expect(headersOf(calls[0] as Call).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(store.getState().mode).toBe("token");
    expect(store.getState().client().authenticated).toBe(true);
  });

  it("F-412 ADR-0116: outside a Studio there is no hint", async () => {
    const { store } = setup({ runtime: async () => null });
    await store.getState().start();
    expect(store.getState().studioHint).toBe(false);
  });

  it("F-402 IO-10: identity() changes on sign in and sign out", async () => {
    const { store } = setup();
    const ids = [store.getState().identity()];
    await store.getState().signIn(TOKEN, false);
    ids.push(store.getState().identity());
    await store.getState().signIn(`${TOKEN}2`, false);
    ids.push(store.getState().identity());
    await store.getState().signOut();
    ids.push(store.getState().identity());
    expect(new Set(ids).size).toBe(4);
  });
});
