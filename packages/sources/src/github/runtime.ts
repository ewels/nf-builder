import type { GithubBases } from "./urls.ts";

/** The file a Studio image serves at the site root (F-412, ADR 0115). Every other host serves `{}` (ADR 0116). */
export const STUDIO_RUNTIME_FILE = "nf-builder-runtime.json";

export interface StudioRuntime {
  readonly github: { readonly proxy: string; readonly token: boolean };
}

/** The Studio shape, or null unless `proxy` is a same-origin absolute path ("/…/", not "//…", no scheme) and `token` is a boolean. */
export function parseStudioRuntime(value: unknown): StudioRuntime | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  const github: unknown = (value as { github?: unknown }).github;
  if (typeof github !== "object" || github === null || Array.isArray(github))
    return null;
  const { proxy, token } = github as { proxy?: unknown; token?: unknown };
  if (typeof token !== "boolean") return null;
  if (
    typeof proxy !== "string" ||
    !proxy.startsWith("/") ||
    proxy.startsWith("//") ||
    !proxy.endsWith("/") ||
    proxy.includes("\\")
  )
    return null;
  return { github: { proxy, token } };
}

/** The proxy's API and raw bases, as absolute URLs on the page's origin, without a trailing slash. */
export function studioGithubBases(
  runtime: StudioRuntime,
  pageUrl: string,
): GithubBases {
  const { proxy } = runtime.github;
  const origin = new URL(pageUrl).origin;
  return {
    api: new URL(`${proxy}api`, origin).href,
    raw: new URL(`${proxy}raw`, origin).href,
  };
}
