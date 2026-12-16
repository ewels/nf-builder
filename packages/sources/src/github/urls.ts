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
