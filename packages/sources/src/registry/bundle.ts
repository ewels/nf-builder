import {
  type BundleFiles,
  MODULE_NAME_PATTERN,
  MODULE_VERSION_PATTERN,
  type SnapshotFile,
  type SnapshotModuleBundle,
} from "@nf-builder/lang-core";
import { RegistryError } from "./errors.ts";
import type { RegistryClient } from "./types.ts";

export interface BundleTree {
  readonly bundle: SnapshotModuleBundle;
  readonly requires: readonly BundleTree[];
}

/** The deepest chain of requires followed (a bundle with no requires is depth 0). */
const MAX_DEPTH = 8;

/** <snapshot>/modules/<name>/<version>.json; the name keeps its "/". Throws "invalid" for a name or version that isn't a plain path. */
export function bundleUrl(
  snapshotUrl: string,
  name: string,
  version: string,
): string {
  if (!MODULE_NAME_PATTERN.test(name)) {
    throw new RegistryError(
      "invalid",
      snapshotUrl,
      `"${name}" is not a registry module name.`,
    );
  }
  if (!MODULE_VERSION_PATTERN.test(version)) {
    throw new RegistryError(
      "invalid",
      snapshotUrl,
      `"${version}" is not a registry module version.`,
    );
  }
  const path = name.split("/").map(encodeURIComponent).join("/");
  return new URL(
    `modules/${path}/${encodeURIComponent(version)}.json`,
    snapshotUrl,
  ).href;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Throws RegistryError("invalid") unless format 1 for exactly this name and version, with well-formed files and requires. */
export function parseBundle(
  value: unknown,
  url: string,
  expected: { name: string; version: string },
): SnapshotModuleBundle {
  const bad = (why: string) =>
    new RegistryError("invalid", url, `Registry bundle ${why}.`);
  if (!isObj(value)) throw bad("is not an object");
  if (value.format !== 1)
    throw bad(`has format ${String(value.format)}, not 1`);
  if (value.name !== expected.name) {
    throw bad(`is for ${String(value.name)}, not ${expected.name}`);
  }
  if (value.version !== expected.version) {
    throw bad(
      `is for version ${String(value.version)}, not ${expected.version}`,
    );
  }
  if (typeof value.checksum !== "string") throw bad("has no checksum");
  if (value.component !== null && typeof value.component !== "string") {
    throw bad("has a malformed component");
  }
  if (!Array.isArray(value.files)) throw bad("has no files list");
  for (const f of value.files as unknown[]) {
    const ok =
      isObj(f) &&
      typeof f.path === "string" &&
      (typeof f.text === "string" || typeof f.base64 === "string");
    if (!ok)
      throw bad("has a file with no path, or with neither text nor base64");
  }
  if (!Array.isArray(value.requires)) throw bad("has no requires list");
  for (const r of value.requires as unknown[]) {
    const ok =
      isObj(r) &&
      typeof r.name === "string" &&
      typeof r.version === "string" &&
      MODULE_NAME_PATTERN.test(r.name) &&
      MODULE_VERSION_PATTERN.test(r.version);
    if (!ok) throw bad("has a malformed requires entry");
  }
  return value as unknown as SnapshotModuleBundle & {
    files: readonly SnapshotFile[];
  };
}

/** The root with every pinned require read recursively. Rejects "invalid" on a cycle or a chain deeper than 8. */
export async function resolveBundles(
  client: Pick<RegistryClient, "bundle">,
  root: SnapshotModuleBundle,
): Promise<BundleTree> {
  async function walk(
    bundle: SnapshotModuleBundle,
    path: readonly string[],
  ): Promise<BundleTree> {
    const here = [...path, bundle.name];
    if (path.length > MAX_DEPTH) {
      throw new RegistryError(
        "invalid",
        bundle.name,
        `${root.name} requires modules nested more than ${MAX_DEPTH} deep.`,
      );
    }
    const requires = await Promise.all(
      bundle.requires.map(async (r) => {
        if (here.includes(r.name)) {
          throw new RegistryError(
            "invalid",
            r.name,
            `${bundle.name} requires ${r.name}, which requires it back.`,
          );
        }
        return walk(await client.bundle(r.name, r.version), here);
      }),
    );
    return { bundle, requires };
  }
  return walk(root, []);
}

/** The tree as the engine's `InsertRegistryModule` takes it: names, versions and files, requires nested. */
export function bundleFilesOf(tree: BundleTree): BundleFiles {
  return {
    name: tree.bundle.name,
    version: tree.bundle.version,
    files: tree.bundle.files,
    requires: tree.requires.map(bundleFilesOf),
  };
}
