// Registry module status (F-506, UX-32, ADR 0091): what the details pane says about a registry folder. Pure: the page
// looks up the latest release and the checksum a fresh install of it would have, the engine reads the folder.
import type { ProjectTree } from "@nf-builder/lang-core";
import type { RegistryFolder } from "../files/types";
import type { ProjectModel } from "../model/project";
import { outermostRegistryFolder } from "../problems/sections";
import { folderChecksum, MODULE_INFO, parseModuleInfo } from "./checksum";

/** One registry folder as it is in the project: what its `.module-info` recorded and what its files add up to now. */
export interface RegistryModuleInfo {
  readonly path: string;
  /** The reference, such as `nf-core/fastqc`. */
  readonly module: string;
  /** The checksum in `.module-info`, null when there is none (a folder this app didn't install). */
  readonly recorded: string | null;
  readonly current: string;
  /** The outermost registry folder this one is nested in (a required module), else null. */
  readonly nestedIn: string | null;
  /** Why a local copy of it can't be made alone (another registry folder includes it), else null (ADR 0091). */
  readonly copyBlock: string | null;
}

/** Where the latest release comes from: in the snapshot, not in it, only on the live registry, or not loadable. */
export type SnapshotState = "ok" | "missing" | "live-only" | "unavailable";

export interface RegistryStatus {
  readonly module: string;
  readonly path: string;
  /** The release the folder is, when it is known to be one; null reads "Unknown version". */
  readonly version: string | null;
  /** The snapshot's latest release. */
  readonly latest: string | null;
  /** The files differ from what `.module-info` recorded, as `nextflow module list` reports MODIFIED. */
  readonly modified: boolean;
  /** The latest release, when the folder isn't known to be it. */
  readonly update: string | null;
  /** The folder has a `.module-info`. */
  readonly tracked: boolean;
  /** Why Update isn't offered although the folder isn't known to be the latest release (F-507), else null. */
  readonly updateBlock: string | null;
  /** The registry folder this one is nested in, when it is a required module of another: it can't be copied alone. */
  readonly nestedIn: string | null;
  /** Why Make local copy is unavailable, else null. */
  readonly copyBlock: string | null;
  readonly upstream: string;
  readonly snapshot: SnapshotState;
}

/** Update is offered: a newer release is known and the folder is tracked, unmodified and top-level (F-507). */
export const canUpdate = (s: RegistryStatus): boolean =>
  s.update !== null && s.updateBlock === null;

const segments = (name: string): string =>
  name.split("/").map(encodeURIComponent).join("/");

/** The module's page on the registry; `/` stays literal. Without a version the registry answers with the latest. */
export const upstreamUrl = (module: string, version?: string): string =>
  `https://registry.nextflow.io/modules/${segments(module)}${
    version === undefined ? "" : `@${encodeURIComponent(version)}`
  }`;

/** Each registry folder's recorded and current checksum. `folders` are the project's registry folders. */
export function registryModuleInfo(
  folders: readonly RegistryFolder[],
  model: ProjectModel,
): RegistryModuleInfo[] {
  const paths = model.paths();
  return folders.map((folder) => {
    const prefix = `${folder.path}/`;
    const files = new Map<string, string | Uint8Array>();
    for (const path of paths)
      if (path.startsWith(prefix))
        files.set(
          path,
          model.bytes(path) ?? model.file(path)?.source.text ?? "",
        );
    const raw = files.get(`${prefix}${MODULE_INFO}`);
    const text =
      raw instanceof Uint8Array ? new TextDecoder().decode(raw) : raw;
    const nestedIn = outermostRegistryFolder(folder.path, folders);
    return {
      path: folder.path,
      module: folder.module,
      recorded: text === undefined ? null : parseModuleInfo(text).checksum,
      current: folderChecksum(folder.path, files),
      nestedIn: nestedIn?.path ?? null,
      copyBlock:
        nestedIn === null ? copyBlockReason(model, folder, folders) : null,
    };
  });
}

/**
 * The status of one folder. `latest` is the snapshot's entry (`version` null for a module only the live registry has),
 * null when the snapshot has no such module, or `"unavailable"`; `expected` is the checksum a fresh install of that
 * release would record (null when there is none to compare with). A folder is a known release when its recorded
 * checksum, or for a folder with no `.module-info` its current one, equals `expected`; nothing else is claimed.
 */
export function registryStatus(
  info: RegistryModuleInfo,
  latest: { readonly version: string | null } | "unavailable" | null,
  expected: string | null,
): RegistryStatus {
  const snapshot: SnapshotState =
    latest === "unavailable"
      ? "unavailable"
      : latest === null
        ? "missing"
        : latest.version === null
          ? "live-only"
          : "ok";
  const newest =
    latest !== null && latest !== "unavailable" ? latest.version : null;
  const tracked = info.recorded !== null;
  const known =
    newest !== null &&
    expected !== null &&
    (tracked ? info.recorded === expected : info.current === expected);
  const version = known ? newest : null;
  const update =
    newest !== null && tracked && !known && info.nestedIn === null
      ? newest
      : null;
  const modified = tracked && info.current !== info.recorded;
  const updateBlock =
    update !== null && modified
      ? "Modified locally: Update would discard the changes. Make a local copy to keep them."
      : newest !== null && !tracked && !known && info.nestedIn === null
        ? "No .module-info, so local changes can't be ruled out: Update isn't offered."
        : null;
  return {
    module: info.module,
    path: info.path,
    version,
    latest: newest,
    modified,
    // a required module is updated with the module that requires it
    update,
    updateBlock,
    tracked,
    nestedIn: info.nestedIn,
    copyBlock: info.copyBlock,
    upstream: upstreamUrl(info.module, version ?? undefined),
    snapshot,
  };
}

/**
 * Where a local copy of a registry folder goes (F-506, FI-22, ADR 0091): the `<scope>` segment of
 * `<base>/modules/<scope>/<rest>` or `subworkflows/<scope>/<rest>` becomes `local`. A name already taken in the tree gets
 * a numbered last segment: `fastqc_2`.
 */
export function localCopyFolder(
  folder: RegistryFolder,
  tree: ProjectTree,
): string {
  const rest = folder.module.slice(folder.module.indexOf("/") + 1);
  const parent = folder.path.slice(
    0,
    folder.path.length - folder.module.length,
  );
  const base = `${parent}local/${rest}`;
  const taken = (path: string) => tree.isFile(path) || tree.isDirectory(path);
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}_${n}`)) return `${base}_${n}`;
}

/**
 * Why `folder` can't be copied alone: a file of another registry folder includes one of its files, so the copy would
 * have to edit read-only code (F-506, ADR 0091). Copying that module first moves the include out of the registry.
 */
export function copyBlockReason(
  model: ProjectModel,
  folder: RegistryFolder,
  registry: readonly RegistryFolder[],
): string | null {
  const prefix = `${folder.path}/`;
  for (const path of model.paths()) {
    if (!path.startsWith(prefix)) continue;
    for (const user of model.dependants(path)) {
      if (user.startsWith(prefix)) continue;
      const owner = outermostRegistryFolder(user, registry);
      if (owner !== null)
        return `${folder.module} is used by registry module ${owner.module}; make a local copy of ${owner.module} first.`;
    }
  }
  return null;
}
