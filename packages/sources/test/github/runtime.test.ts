import { describe, expect, it } from "vitest";
import {
  parseStudioRuntime,
  studioGithubBases,
} from "../../src/github/runtime.ts";

const github = (proxy: unknown, token: unknown = true) => ({
  github: { proxy, token },
});

describe("Studio runtime", () => {
  it("F-412 IO-19: parseStudioRuntime accepts the Studio shape and returns null for {}, null, arrays, a non-string proxy, https://… or //… proxies, a proxy without a leading or trailing slash, and a non-boolean token", () => {
    expect(parseStudioRuntime(github("/github/"))).toEqual(github("/github/"));
    expect(parseStudioRuntime(github("/github/", false))).toEqual(
      github("/github/", false),
    );
    for (const bad of [
      {},
      null,
      [],
      "x",
      { github: null },
      { github: [] },
      github(1),
      github("https://evil.example/github/"),
      github("//evil.example/github/"),
      github("github/"),
      github("/github"),
      github("/github/", "yes"),
      { github: { proxy: "/github/" } },
    ])
      expect(parseStudioRuntime(bad)).toBeNull();
  });

  it("F-412 IO-19: studioGithubBases resolves /github/ against the page origin to …/github/api and …/github/raw", () => {
    const runtime = parseStudioRuntime(github("/github/"));
    if (runtime === null) throw new Error("runtime");
    expect(
      studioGithubBases(runtime, "https://studio.example/some/page"),
    ).toEqual({
      api: "https://studio.example/github/api",
      raw: "https://studio.example/github/raw",
    });
  });
});
