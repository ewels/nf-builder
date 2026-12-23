import type { GithubClient } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";
import {
  createRemoteRepository,
  linkFor,
  repoChoice,
  resolveOwner,
} from "../src/github/create-repo-flow";

const made = {
  owner: "x",
  name: "n",
  fullName: "x/n",
  defaultBranch: "main",
  private: true,
};
const client = (login = "Octo") => {
  const c = {
    user: vi.fn(async () => ({ login })),
    createRepository: vi.fn(async () => made),
  };
  return {
    c,
    deps: (l: string | null) => ({
      client: () => c as unknown as GithubClient,
      login: () => l,
    }),
  };
};
const choice = { owner: "octo", name: "n", private: true };

describe("F-413 create repository flow", () => {
  it("F-413 IO-22: createRemoteRepository posts to the user endpoint when the owner is the login (case-insensitive), else to the organisation", async () => {
    const { c, deps } = client();
    await createRemoteRepository(deps("OCTO"), choice);
    expect(c.createRepository).toHaveBeenLastCalledWith(
      { owner: "octo", org: false, name: "n", private: true },
      undefined,
    );
    await createRemoteRepository(deps("someone"), { ...choice, owner: "acme" });
    expect(c.createRepository).toHaveBeenLastCalledWith(
      expect.objectContaining({ owner: "acme", org: true }),
      undefined,
    );
    expect(c.user).not.toHaveBeenCalled();
  });

  it("F-413 IO-19 IO-22: in a Studio (login unknown) GET /user decides the endpoint, and resolveOwner returns that login or null on failure", async () => {
    const { c, deps } = client("Octo");
    await createRemoteRepository(deps(null), choice);
    expect(c.user).toHaveBeenCalledTimes(1);
    expect(c.createRepository).toHaveBeenLastCalledWith(
      expect.objectContaining({ org: false }),
      undefined,
    );
    expect(await resolveOwner(deps(null))).toBe("Octo");
    expect(await resolveOwner(deps("me"))).toBe("me");
    c.user.mockRejectedValue(new Error("no"));
    expect(await resolveOwner(deps(null))).toBeNull();
  });
});

describe("F-725 shared parts", () => {
  it("F-725 IO-22: repoChoice names the field a problem belongs on", () => {
    const form = { enabled: true, owner: "octo", name: "n", private: false };
    expect(repoChoice(form)).toEqual({
      owner: "octo",
      name: "n",
      private: false,
    });
    expect(repoChoice({ ...form, owner: "" })).toEqual({
      error: "Enter the account or organisation that will own it.",
      field: "owner",
    });
    expect(repoChoice({ ...form, name: "a b" })).toMatchObject({
      field: "name",
    });
  });

  it("F-725 IO-22: linkFor takes the retry sentence", async () => {
    const failing = {
      branchHead: async () => {
        throw new Error("no");
      },
    } as unknown as GithubClient;
    await expect(
      linkFor(failing, made, {
        sleep: async () => {},
        retry: "Choose Link this project to try again.",
      }),
    ).rejects.toThrow(
      "Created x/n on GitHub, but couldn't read it yet. Choose Link this project to try again.",
    );
    await expect(
      linkFor(failing, made, { sleep: async () => {} }),
    ).rejects.toThrow("Press Create project to try again.");
  });
});
