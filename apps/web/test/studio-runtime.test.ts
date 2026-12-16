import { describe, expect, it, vi } from "vitest";
import { loadStudioRuntime } from "../src/github/studio-runtime";

const STUDIO = { github: { proxy: "/github/", token: true } };

describe("F-412 Studio runtime file", () => {
  it("F-412 IO-19: loadStudioRuntime requests ${BASE_URL}nf-builder-runtime.json with no-store and returns null on 404, a network error, bad JSON or an invalid shape, and the parsed runtime otherwise", async () => {
    const ok = vi.fn(async () => Response.json(STUDIO));
    expect(await loadStudioRuntime(ok, "/nf-builder/")).toEqual(STUDIO);
    expect(ok).toHaveBeenCalledWith("/nf-builder/nf-builder-runtime.json", {
      cache: "no-store",
    });
    const answers: (() => Response | Promise<Response>)[] = [
      () => new Response("{}", { status: 404 }),
      () => {
        throw new TypeError("offline");
      },
      () => new Response("{", { status: 200 }),
      () => Response.json({}),
      () => Response.json({ github: { proxy: "https://x/", token: true } }),
    ];
    for (const answer of answers)
      expect(await loadStudioRuntime(async () => answer(), "/")).toBeNull();
  });
});
