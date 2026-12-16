import { GithubError } from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import { pushProblem } from "../src/github/push-messages";

const TOKEN = "f409-unit-token";
const ctx = { repo: "o/n", touchesWorkflows: false, studio: false };
const err = (
  kind: ConstructorParameters<typeof GithubError>[0],
  detail: ConstructorParameters<typeof GithubError>[2] = {},
) => new GithubError(kind, `fixed text, not ${TOKEN}`, detail);

describe("F-409 push problems", () => {
  it("F-409 step 3 ADR-0114 QA-33: 401, 403/404 on a write, a workflow refusal, network and rate limit give the point 8 copy and no token", () => {
    const unauthorized = pushProblem(err("unauthorized"), ctx);
    expect(unauthorized.title).toBe("GitHub didn't accept the token");
    expect(unauthorized.message).toContain("Nothing was pushed.");
    expect(unauthorized.signIn).toBe(true);
    expect(unauthorized.retry).toBe(false);

    const denied = pushProblem(err("no-write-access"), ctx);
    expect(denied.title).toBe("The token can't write to o/n");
    expect(denied.message).toBe(
      "Give the token access to o/n with Contents: Read and write, then try again. Nothing was pushed.",
    );

    const workflow = pushProblem(err("workflow-permission"), ctx);
    expect(workflow.title).toBe(
      "Pushing workflow files needs the Workflows permission",
    );
    expect(workflow.message).toContain("Workflows: Read and write");
    expect(
      pushProblem(err("no-write-access", { status: 403 }), {
        ...ctx,
        touchesWorkflows: true,
      }).title,
    ).toBe("Pushing workflow files needs the Workflows permission");

    const network = pushProblem(err("network"), ctx);
    expect(network.title).toBe("Couldn't reach GitHub");
    expect(network.retry).toBe(true);

    const limited = pushProblem(
      err("rate-limited", { retryAfterSeconds: 90 }),
      ctx,
    );
    expect(limited.title).toBe("GitHub is limiting requests");
    expect(limited.message).toContain("Nothing was pushed.");
    expect(limited.retry).toBe(true);

    for (const p of [unauthorized, denied, workflow, network, limited])
      expect(JSON.stringify(p)).not.toContain(TOKEN);
  });

  it("F-409 ADR-0118: a rejected push shows GitHub's sanitised message; any other error shows its status", () => {
    const rejected = pushProblem(
      err("rejected", { status: 422, remoteMessage: "Protected branch" }),
      ctx,
    );
    expect(rejected.message).toContain("Protected branch");
    expect(rejected.message).toContain("Nothing was pushed.");
    const other = pushProblem(err("unexpected", { status: 500 }), ctx);
    expect(other.title).toBe("The push didn't finish");
    expect(other.message).toBe(
      "GitHub answered with an error (HTTP 500). Nothing was pushed.",
    );
    expect(pushProblem(new Error("boom"), ctx).title).toBe(
      "The push didn't finish",
    );
  });

  it("F-409 ADR-0118: an over-limit push shows its fixed message", () => {
    const over = pushProblem(
      new GithubError(
        "rejected",
        "Push fewer files at a time, or use git.",
        {},
      ),
      ctx,
    );
    expect(over.message).toContain("Push fewer files at a time, or use git.");
  });

  it("F-409 IO-17: not-fast-forward and ref-exists name the branches and ask for a new branch or another name", () => {
    const stale = pushProblem(err("not-fast-forward", {}), {
      ...ctx,
      branch: "main",
    });
    expect(stale).toMatchObject({
      code: "not-fast-forward",
      message:
        "main changed on GitHub while pushing, so it wasn't updated. Push to a new branch instead.",
    });
    const taken = pushProblem(err("ref-exists", {}), {
      ...ctx,
      branch: "feature/x",
    });
    expect(taken).toMatchObject({
      code: "ref-exists",
      message:
        "A branch named feature/x already exists on GitHub. Choose another name.",
    });
  });
});
