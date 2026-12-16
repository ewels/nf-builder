import type { RepoRef } from "./repo.ts";

export const API_ORIGIN = "https://api.github.com";
export const RAW_ORIGIN = "https://raw.githubusercontent.com";

/** Where API and raw requests go: no trailing slash; may be relative (Studio, ADR 0114). */
export interface GithubBases {
  readonly api: string;
  readonly raw: string;
}

export const GITHUB_BASES: GithubBases = { api: API_ORIGIN, raw: RAW_ORIGIN };

const base = (r: RepoRef, b: GithubBases): string =>
  `${b.api}/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`;

/** The commit a ref (default: HEAD, the default branch) points to. */
export const commitUrl = (
  r: RepoRef,
  ref: string | null,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/commits/${encodeURIComponent(ref ?? "HEAD")}`;

export const treeUrl = (
  r: RepoRef,
  sha: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/trees/${sha}?recursive=1`;

export const rawUrl = (
  r: RepoRef,
  sha: string,
  path: string,
  b: GithubBases = GITHUB_BASES,
): string =>
  `${b.raw}/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}/${sha}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

/** One file by blob SHA, through the API (ADR 0009, ADR 0116). */
export const blobUrl = (
  r: RepoRef,
  sha: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/blobs/${sha}`;

export const userUrl = (b: GithubBases = GITHUB_BASES): string =>
  `${b.api}/user`;

const segments = (name: string): string =>
  name.split("/").map(encodeURIComponent).join("/");

export const repoUrl = (r: RepoRef, b: GithubBases = GITHUB_BASES): string =>
  base(r, b);

export const branchRefUrl = (
  r: RepoRef,
  branch: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/ref/heads/${segments(branch)}`;

export const tagRefUrl = (
  r: RepoRef,
  tag: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/ref/tags/${segments(tag)}`;

export const matchingBranchesUrl = (
  r: RepoRef,
  prefix: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/matching-refs/heads/${segments(prefix)}`;

export const gitCommitUrl = (
  r: RepoRef,
  sha: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/commits/${sha}`;

export const gitCommitsUrl = (
  r: RepoRef,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/commits`;

export const gitBlobsUrl = (
  r: RepoRef,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/blobs`;

export const gitTreesUrl = (
  r: RepoRef,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/trees`;

export const refsUrl = (r: RepoRef, b: GithubBases = GITHUB_BASES): string =>
  `${base(r, b)}/git/refs`;

export const updateBranchUrl = (
  r: RepoRef,
  branch: string,
  b: GithubBases = GITHUB_BASES,
): string => `${base(r, b)}/git/refs/heads/${segments(branch)}`;

/** Web links opened in a new tab, never fetched; github.com even in a Studio. */
export const webCommitUrl = (repo: string, sha: string): string =>
  `https://github.com/${repo}/commit/${sha}`;

export const webCompareUrl = (
  repo: string,
  base: string,
  head: string,
): string =>
  `https://github.com/${repo}/compare/${segments(base)}...${segments(head)}?expand=1`;
