// Registry module status for the details pane (F-506, UX-32, ADR 0091): the engine says what each registry folder
// holds, the snapshot says what its latest release is, and the checksum a fresh install of that release would record
// tells whether the folder is that release. Releases are fetched once per name and version for the session.
import {
  type EngineApi,
  installChecksum,
  type RegistryModuleInfo,
  type RegistryStatus,
  registryStatus,
} from "@nf-builder/engine";
import {
  bundleFilesOf,
  type RegistryClient,
  resolveBundles,
} from "@nf-builder/sources";
import { useEffect, useState } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { registryStore } from "./registry-store";

export interface RegistryStatusDeps {
  readonly client: () => Pick<RegistryClient, "index" | "bundle">;
  readonly engine: () => Pick<EngineApi, "registryModules">;
}

/** One release as the snapshot has it: the files to install and the checksum a fresh install records (F-507). */
export interface Release {
  readonly files: ReturnType<typeof bundleFilesOf>;
  readonly checksum: string;
}

export interface RegistryStatuses {
  /** The release `name@version`, fetched once per session; null when its bundle can't be read. */
  release(name: string, version: string): Promise<Release | null>;
  /**
   * The status of each registry folder in `paths`. The latest release is fetched to compare checksums for a folder with
   * a `.module-info`, and for any folder when `details` is set (a selected call); a summary row of a folder with none
   * makes no request.
   */
  statuses(
    paths: readonly string[],
    options: { readonly details: boolean },
  ): Promise<ReadonlyMap<string, RegistryStatus>>;
}

export function createRegistryStatus(
  deps: RegistryStatusDeps,
): RegistryStatuses {
  /** The checksum of a fresh install of `name@version`, or null when its bundle can't be read. */
  const expected = new Map<string, Promise<Release | null>>();
  const releaseOf = (name: string, version: string) => {
    const key = `${name}@${version}`;
    let found = expected.get(key);
    if (found === undefined) {
      const client = deps.client();
      found = client
        .bundle(name, version)
        .then((root) => resolveBundles(client, root))
        .then((tree) => {
          const files = bundleFilesOf(tree);
          return { files, checksum: installChecksum(files) };
        })
        .catch(() => {
          // a failed read isn't kept: the next ask tries again
          expected.delete(key);
          return null;
        });
      expected.set(key, found);
    }
    return found;
  };

  async function statusOf(
    info: RegistryModuleInfo,
    index: Awaited<ReturnType<RegistryClient["index"]>> | null,
    fetch: boolean,
  ): Promise<RegistryStatus> {
    if (index === null) return registryStatus(info, "unavailable", null);
    const listed = index.modules.find((m) => m.name === info.module) ?? null;
    if (listed === null) return registryStatus(info, null, null);
    if (listed.version === null || !fetch)
      return registryStatus(info, { version: listed.version }, null);
    const found = await releaseOf(info.module, listed.version);
    const sum = found?.checksum ?? null;
    return sum === null
      ? registryStatus(info, "unavailable", null)
      : registryStatus(info, { version: listed.version }, sum);
  }

  return {
    release: releaseOf,
    async statuses(paths, options) {
      const wanted = new Set(paths);
      const infos = (await deps.engine().registryModules()).filter((i) =>
        wanted.has(i.path),
      );
      if (infos.length === 0) return new Map();
      let index: Awaited<ReturnType<RegistryClient["index"]>> | null = null;
      try {
        index = await deps.client().index();
      } catch {
        index = null;
      }
      const out = new Map<string, RegistryStatus>();
      await Promise.all(
        infos.map(async (info) =>
          out.set(
            info.path,
            await statusOf(
              info,
              index,
              options.details || info.recorded !== null,
            ),
          ),
        ),
      );
      return out;
    },
  };
}

const shared = createRegistryStatus({
  client: () => registryStore.getState().client(),
  engine: getEngine,
});

export const release = shared.release;

/**
 * The statuses of `paths` (registry folders) at the project's current revision: "loading" until they arrive, and an
 * empty map when the engine can't say. Nothing is requested for an empty list.
 */
export function useRegistryStatuses(
  paths: readonly string[],
  details: boolean,
): ReadonlyMap<string, RegistryStatus> | "loading" {
  const revision = useWorkspace((s) => s.summary?.revision ?? null);
  const key = `${revision}|${details}|${paths.join("\n")}`;
  const [done, setDone] = useState<{
    readonly key: string;
    readonly map: ReadonlyMap<string, RegistryStatus>;
  } | null>(null);
  // `key` stands for the revision, `details` and `paths`
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (paths.length === 0 || revision === null) return;
    let live = true;
    shared
      .statuses(paths, { details })
      .catch(() => new Map<string, RegistryStatus>())
      .then((map) => {
        if (live) setDone({ key, map });
      });
    return () => {
      live = false;
    };
  }, [key]);
  if (paths.length === 0) return new Map();
  return done?.key === key ? done.map : "loading";
}

/** The status of one registry folder, for a selected call: null when `path` is null. */
export function useRegistryStatus(
  path: string | null,
): RegistryStatus | "loading" | null {
  const all = useRegistryStatuses(path === null ? [] : [path], true);
  if (path === null) return null;
  return all === "loading" ? "loading" : (all.get(path) ?? null);
}
