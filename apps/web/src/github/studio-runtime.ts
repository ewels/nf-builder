// The Studio's runtime file (F-412, IO-19, ADR 0115, ADR 0116): read once at start-up from `nf-builder-runtime.json`.
// Every build serves `{}` there; only the Studio image names a same-origin GitHub proxy.
import {
  parseStudioRuntime,
  STUDIO_RUNTIME_FILE,
  type StudioRuntime,
  studioGithubBases,
} from "@nf-builder/sources/github";
import type { StudioGithub } from "./account-store";

/** The parsed runtime file, or null on a non-200 status, a network error, bad JSON or an invalid shape. */
export async function loadStudioRuntime(
  fetchFn: typeof fetch = (url, init) => globalThis.fetch(url, init),
  base: string = import.meta.env.BASE_URL,
): Promise<StudioRuntime | null> {
  try {
    const response = await fetchFn(`${base}${STUDIO_RUNTIME_FILE}`, {
      cache: "no-store",
    });
    if (response.status !== 200) return null;
    return parseStudioRuntime(await response.json());
  } catch {
    return null;
  }
}

/** The account store's runtime seam: the proxy's bases on the page's origin, and whether it holds a token. */
export async function studioGithub(): Promise<StudioGithub | null> {
  const runtime = await loadStudioRuntime();
  if (runtime === null) return null;
  return {
    bases: studioGithubBases(runtime, globalThis.location.href),
    tokenAvailable: runtime.github.token,
  };
}
