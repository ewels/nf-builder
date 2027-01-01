// F-607, FI-54, ADRs 0097 and 0142: the pinned Pyodide core and the six wheels the metro map renderer and editor load.
// Build time only (hosts: ADR 0017): fetched, or read from vendor/, into .cache/metro-runtime/<pyodide>/ and checked by
// sha256; the site serves them from its own origin at metro/<pyodide>/<file>, so the app calls no new host.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const RUNTIME_PINS_FILE = join(HERE, "metro-runtime.json");
export const RUNTIME_CACHE = join(HERE, "..", ".cache/metro-runtime");
const REPOSITORY = join(HERE, "..");
/** Hosts this build-time tool may call (ADR 0017, ADR 0097). */
export const BUILD_HOSTS: readonly string[] = [
  "cdn.jsdelivr.net",
  "files.pythonhosted.org",
];

export type RuntimeAsset = {
  path: string;
  /** Where the build gets it: one of the two. `file` is relative to the repository, under vendor/. */
  url?: string;
  file?: string;
  sha256: string;
  bytes: number;
};
export type RuntimePins = {
  pyodide: string;
  nfMetro: string;
  assets: RuntimeAsset[];
};

const ROOTS = ["pyodide/", "wheels/"];

function check(asset: RuntimeAsset, seen: Set<string>): void {
  const bad = (reason: string): never => {
    throw new Error(`metro-runtime.json: ${asset.path}: ${reason}`);
  };
  if (
    typeof asset.path !== "string" ||
    isAbsolute(asset.path) ||
    asset.path.split("/").includes("..") ||
    !ROOTS.some((r) => asset.path.startsWith(r))
  )
    bad("the path must be relative and under pyodide/ or wheels/");
  if ((asset.url === undefined) === (asset.file === undefined))
    bad("there must be a url or a file, not both");
  if (asset.file !== undefined) {
    if (
      !asset.file.startsWith("vendor/") ||
      asset.file.split("/").includes("..")
    )
      bad("the file must be under vendor/");
  } else {
    const url = URL.parse(asset.url ?? "") ?? bad("the URL is not valid");
    if (url.protocol !== "https:") bad("the URL must be https");
    if (!BUILD_HOSTS.includes(url.hostname))
      bad(`the host ${url.hostname} is not in the build-time host list`);
  }
  if (!/^[0-9a-f]{64}$/.test(asset.sha256))
    bad("sha256 must be 64 lowercase hex characters");
  if (!Number.isInteger(asset.bytes) || asset.bytes <= 0)
    bad("bytes must be a positive integer");
  if (seen.has(basename(asset.path))) bad("the file name appears twice");
  seen.add(basename(asset.path));
}

export function readRuntimePins(file: string = RUNTIME_PINS_FILE): RuntimePins {
  const pins = JSON.parse(readFileSync(file, "utf8")) as RuntimePins;
  const seen = new Set<string>();
  for (const asset of pins.assets) check(asset, seen);
  return pins;
}

/** Where a pinned file is served and cached: the file name under the Pyodide version. */
export const runtimeFileName = (asset: RuntimeAsset): string =>
  basename(asset.path);

const sha256 = (data: Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

function upToDate(asset: RuntimeAsset, file: string): boolean {
  try {
    return (
      statSync(file).size === asset.bytes &&
      sha256(readFileSync(file)) === asset.sha256
    );
  } catch {
    return false;
  }
}

async function download(
  url: string,
  fetchImpl: typeof fetch,
): Promise<Uint8Array> {
  const response = await fetchImpl(url);
  if (!response.ok)
    throw new Error(
      `metro runtime: ${url} answered ${response.status}. The build needs the pinned Pyodide files (ADR 0097).`,
    );
  return new Uint8Array(await response.arrayBuffer());
}

/** Fetches or copies what is missing or differs into `<cacheDir>/<pyodide>/`; throws when a file can't be had or doesn't match its pin. Returns that directory. */
export async function fetchRuntime(
  cacheDir: string = RUNTIME_CACHE,
  fetchImpl: typeof fetch = fetch,
  pins: RuntimePins = readRuntimePins(),
  root: string = REPOSITORY,
): Promise<string> {
  const dir = join(cacheDir, pins.pyodide);
  mkdirSync(dir, { recursive: true });
  for (const asset of pins.assets) {
    const file = join(dir, runtimeFileName(asset));
    if (upToDate(asset, file)) continue;
    const data =
      asset.file === undefined
        ? await download(asset.url as string, fetchImpl)
        : readFileSync(join(root, asset.file));
    const got = sha256(data);
    if (got !== asset.sha256 || data.length !== asset.bytes)
      throw new Error(
        `metro runtime: ${asset.file ?? asset.url} has sha256 ${got}, not the pinned ${asset.sha256}. If upstream changed, re-pin it in scripts/metro-runtime.json in its own PR.`,
      );
    writeFileSync(file, data);
  }
  return dir;
}
