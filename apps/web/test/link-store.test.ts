import { GithubError } from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import { createLinkStore, NEW_LINK } from "../src/github/link-store";
import type { ToastInput } from "../src/ui/toast-store";
import type { ProjectMeta } from "../src/workspace/types";

const SHA = "a".repeat(40);
const TOKEN = "ghp_secret123";
const form = { enabled: true, owner: "octo", name: "pipe", private: true };

const gate = () => {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open: () => open() };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Two projects without a repository, `p` open on its GitHub page. */
function setup() {
  const projects = new Map<string, ProjectMeta>(
    ["p", "q"].map((id) => [
      id,
      { id, name: id.toUpperCase() } as unknown as ProjectMeta,
    ]),
  );
  const state = {
    open: "p",
    shown: true,
    mode: "token" as "token" | "none" | "studio",
    events: [] as string[],
    posts: [] as string[],
    linked: [] as string[],
    saveError: null as string | null,
    createFail: null as Error | null,
    readFail: null as Error | null,
    linkFail: null as Error | null,
    checkFail: null as Error | null,
    hold: null as Promise<void> | null,
  };
  const workspace = {
    flush: async () => {
      state.events.push("save");
      return state.saveError === null
        ? { status: "saved" as const, error: null }
        : { status: "failed" as const, error: state.saveError };
    },
    checkLinkable: async () => {
      state.events.push("check");
      if (state.checkFail !== null) throw state.checkFail;
    },
    linkProject: async (
      id: string,
      link: { source: ProjectMeta["source"] },
    ) => {
      state.events.push("link");
      if (state.linkFail !== null) throw state.linkFail;
      state.linked.push(id);
      const next = { ...projects.get(id), source: link.source } as ProjectMeta;
      projects.set(id, next);
      return next;
    },
  };
  const client = {
    authenticated: true,
    token: TOKEN,
    user: async () => ({ login: "octo" }),
    createRepository: async (r: { owner: string; name: string }) => {
      state.events.push("create");
      state.posts.push(`${r.owner}/${r.name}`);
      await state.hold;
      if (state.createFail !== null) throw state.createFail;
      return {
        owner: r.owner,
        name: r.name,
        fullName: `${r.owner}/${r.name}`,
        defaultBranch: "main",
        private: true,
      };
    },
    branchHead: async () => {
      state.events.push("read");
      if (state.readFail !== null) throw state.readFail;
      return SHA;
    },
    commitTree: async () => "t",
    listTree: async () => [
      { path: "README.md", type: "blob", mode: "100644", sha: "b".repeat(40) },
    ],
  };
  const toasts: ToastInput[] = [];
  const store = createLinkStore({
    workspace: () => workspace as never,
    client: () => client as never,
    account: () => ({ mode: state.mode, login: "octo", epoch: 1 }),
    project: (id) => projects.get(id) ?? null,
    shown: (id) => state.shown && id === state.open,
    markCreated: (id) => state.events.push(`mark ${id}`),
    notify: (t) => toasts.push(t),
    sleep: async () => {},
  });
  const session = (id = "p") => store.getState().sessions[id] ?? NEW_LINK;
  const submit = (id = "p", f = form) => store.getState().submit(id, f);
  return { state, store, session, submit, toasts, projects };
}

describe("F-725 link store", () => {
  it("F-725 step 1 IO-22: submit saves, creates, reads and links in that order, and marks the project", async () => {
    const t = setup();
    await t.submit();
    expect(t.state.events).toEqual([
      "save",
      "check",
      "create",
      "read",
      "mark p",
      "link",
    ]);
    expect(t.projects.get("p")?.source).toEqual({
      kind: "github",
      repo: "octo/pipe",
      ref: null,
      sha: SHA,
    });
    expect(t.store.getState().sessions).toEqual({});
    expect(t.toasts).toEqual([
      {
        key: "link:p",
        tone: "success",
        text: "Created octo/pipe and linked P to it.",
      },
    ]);
    // a linked project is never given another repository
    await t.submit();
    expect(t.state.posts).toEqual(["octo/pipe"]);
  });

  it("F-725 IO-22: a second submit while one runs does nothing, and nothing edits it", async () => {
    const t = setup();
    const held = gate();
    t.state.hold = held.wait;
    const first = t.submit();
    expect(t.session().phase).toEqual({ kind: "creating", slug: "octo/pipe" });
    await t.submit();
    t.store.getState().edit("p", { name: "other" });
    t.store.getState().forget("p");
    expect(t.session().typed.name).toBeNull();
    await tick();
    await t.submit();
    held.open();
    await first;
    expect(t.state.posts).toEqual(["octo/pipe"]);
  });

  it("F-725 step 3 IO-22: a failed read or link keeps the repository, and trying again never creates another", async () => {
    const t = setup();
    t.state.readFail = new GithubError("network", "offline");
    await t.submit();
    expect(t.session().created?.fullName).toBe("octo/pipe");
    expect(t.session().phase.kind).toBe("idle");
    expect(t.session().problem).toEqual({
      message:
        "Created octo/pipe on GitHub, but couldn't read it yet. Choose Link this project to try again.",
      field: null,
      signIn: false,
    });
    t.state.readFail = null;
    t.state.linkFail = new Error("The disk is full.");
    // the fields are locked: whatever they say, the kept repository is linked
    await t.submit("p", { ...form, name: "other" });
    expect(t.session().problem?.message).toBe(
      "Created octo/pipe on GitHub, but couldn't link this project to it: The disk is full.",
    );
    t.state.linkFail = null;
    await t.submit();
    expect(t.state.linked).toEqual(["p"]);
    expect(t.state.posts).toEqual(["octo/pipe"]);
    expect(t.store.getState().sessions).toEqual({});
  });

  it("F-725 UX-63: Use another repository forgets the created one and keeps what was typed", async () => {
    const t = setup();
    t.store.getState().edit("p", { name: "pipe" });
    t.state.readFail = new GithubError("network", "offline");
    await t.submit();
    t.store.getState().forget("p");
    expect(t.session().created).toBeNull();
    expect(t.session().problem).toBeNull();
    expect(t.session().typed.name).toBe("pipe");
    expect(t.session().typed.owner).toBeNull();
  });

  it("F-725 step 2 IO-22: a taken name and a refused token set the field's problem and link nothing", async () => {
    const t = setup();
    t.state.createFail = new GithubError("repo-exists", "x");
    await t.submit();
    expect(t.session().problem).toEqual({
      message:
        "octo/pipe already exists on GitHub. Choose another repository name. Nothing was created.",
      field: "name",
      signIn: false,
    });
    t.store.getState().edit("p", { name: "free" });
    expect(t.session().problem).toBeNull();
    t.state.createFail = new GithubError("repo-create-refused", "x");
    await t.submit();
    expect(t.session().problem?.field).toBe("owner");
    t.state.createFail = new GithubError("unauthorized", "x");
    await t.submit();
    expect(t.session().problem?.signIn).toBe(true);
    expect(t.session().created).toBeNull();
    expect(t.state.linked).toEqual([]);
    expect(t.state.posts).toHaveLength(3);
  });

  it("F-725 IO-22: a name that isn't valid is said on its field and nothing is sent", async () => {
    const t = setup();
    await t.submit("p", { ...form, name: "a b" });
    expect(t.session().problem?.field).toBe("name");
    expect(t.state.events).toEqual([]);
  });

  it("F-725 IO-22: a failed save stops before GitHub is asked", async () => {
    const t = setup();
    t.state.saveError = "Quota exceeded";
    await t.submit();
    expect(t.session().problem?.message).toBe(
      "The project couldn't be saved: Quota exceeded. Nothing was created.",
    );
    expect(t.state.posts).toEqual([]);
  });

  it("F-725 UX-63: an attempt belongs to its project, goes on after it is left, and says how it ended", async () => {
    const t = setup();
    const held = gate();
    t.state.hold = held.wait;
    const running = t.submit();
    t.state.open = "q";
    expect(t.session("q")).toBe(NEW_LINK);
    await tick();
    held.open();
    await running;
    expect(t.state.linked).toEqual(["p"]);
    expect(t.session("q")).toBe(NEW_LINK);
    expect(t.projects.get("q")?.source).toBeUndefined();

    t.state.createFail = new GithubError("network", "offline");
    t.state.open = "p";
    await t.submit("q");
    expect(t.toasts.at(-1)).toEqual({
      key: "link:q",
      tone: "error",
      text: "Couldn't create a repository for Q. Open its GitHub page to see why.",
    });
    t.state.createFail = null;
    t.state.readFail = new GithubError("network", "offline");
    await t.submit("q");
    expect(t.toasts.at(-1)?.text).toBe(
      "Created octo/pipe on GitHub, but Q isn't linked to it yet. Open its GitHub page to try again.",
    );
    // shown on the page instead of a toast
    t.state.open = "q";
    const count = t.toasts.length;
    await t.submit("q");
    expect(t.toasts).toHaveLength(count);
  });

  it("F-725 UX-63: a project deleted during the attempt is said once the repository exists", async () => {
    const t = setup();
    const held = gate();
    t.state.hold = held.wait;
    t.state.linkFail = new Error("This project was deleted in another tab.");
    const running = t.submit();
    await tick();
    t.projects.delete("p");
    held.open();
    await running;
    expect(t.store.getState().sessions).toEqual({});
    expect(t.toasts.at(-1)?.text).toBe(
      "Created octo/pipe on GitHub, but the project was deleted before it could be linked.",
    );
  });

  const LINKED = "This project was linked to GitHub in another tab.";
  const DELETED = "This project was deleted in another tab.";

  it("F-725 IO-22: a project linked or deleted in another tab gets no POST, and says so once, on the page or in a toast", async () => {
    for (const [reason, message] of [
      [
        LINKED,
        "P was linked to GitHub in another tab. Nothing was created. Reload this page to see it.",
      ],
      [DELETED, "P was deleted in another tab. Nothing was created."],
    ] as const) {
      for (const shown of [true, false]) {
        const t = setup();
        t.state.shown = shown;
        t.state.checkFail = new Error(reason);
        await t.submit();
        expect(t.state.posts).toEqual([]);
        expect(t.session().phase.kind).toBe("idle");
        expect(t.session().problem).toEqual({
          message,
          field: null,
          signIn: false,
        });
        expect(t.toasts).toEqual(
          shown ? [] : [{ key: "link:p", tone: "error", text: message }],
        );
      }
    }
  });

  it("F-725 IO-22: a link refused after creating drops the repository, keeps what was typed and names it", async () => {
    for (const [reason, message] of [
      [
        LINKED,
        "Created octo/pipe on GitHub, but couldn't link P to it: it was linked to GitHub in another tab. Reload this page to see it.",
      ],
      [
        DELETED,
        "Created octo/pipe on GitHub, but P was deleted before it could be linked.",
      ],
    ] as const) {
      for (const shown of [true, false]) {
        const t = setup();
        t.state.shown = shown;
        t.store.getState().edit("p", { name: "pipe" });
        t.state.linkFail = new Error(reason);
        await t.submit();
        expect(t.session().created).toBeNull();
        expect(t.session().typed.name).toBe("pipe");
        expect(t.session().problem?.message).toBe(message);
        expect(t.toasts).toEqual(
          shown ? [] : [{ key: "link:p", tone: "error", text: message }],
        );
      }
    }
  });

  it("F-725 IO-22 QA-33: a token refused while reading offers Sign in and keeps the repository", async () => {
    const t = setup();
    t.state.readFail = new GithubError("unauthorized", "x");
    await t.submit();
    expect(t.session().problem).toEqual({
      message:
        "Created octo/pipe on GitHub, but GitHub didn't accept the token. Sign in again with a new token.",
      field: null,
      signIn: true,
    });
    expect(t.session().created?.fullName).toBe("octo/pipe");
    // a Studio has no sign-in
    t.state.mode = "studio";
    await t.submit();
    expect(t.session().problem?.signIn).toBe(false);
    t.state.mode = "token";
    t.state.readFail = null;
    await t.submit();
    expect(t.state.posts).toEqual(["octo/pipe"]);
    expect(t.state.linked).toEqual(["p"]);
  });

  it("F-725 QA-33: neither the state nor a toast holds the token", async () => {
    const t = setup();
    t.state.shown = false;
    for (const set of [
      () => {
        t.state.createFail = new Error(`bad ${TOKEN}`);
      },
      () => {
        t.state.createFail = null;
        t.state.readFail = new Error(`bad ${TOKEN}`);
      },
    ]) {
      set();
      await t.submit();
      expect(
        JSON.stringify([t.store.getState().sessions, t.toasts]),
      ).not.toContain(TOKEN);
    }
  });
});
