// Registry module status (F-506, UX-32, ADR 0091): what the details pane says about a registry folder. Pure: the page
// looks up the latest release and the checksum a fresh install of it would have, the engine reads the folder.
import type { ProjectTree } from "@nf-builder/lang-core";
import type { RegistryFolder } from "../files/types";
import type { ProjectModel } from "../model/project";
import { folderChecksum, parseModuleInfo } from "./checksum";

const MODULE_INFO = ".module-info";

/** One registry folder as it is in the project: what its `.module-info` recorded and what its files add up to now. */
export interface RegistryModuleInfo {
  readonly path: string;
  /** The reference, such as `nf-core/fastqc`. */
  readonly module: string;
  /** The checksum in `.module-info`, null when there is none (a folder this app didn't install). */
  readonly recorded: string | null;
  readonly current: string;
  /** The registry folder this one is nested in (a required module), else null. */
  readonly nestedIn: string | null;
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
  /** The registry folder this one is nested in, when it is a required module of another: it can't be copied alone. */
  readonly nestedIn: string | null;
  readonly upstream: string;
  readonly snapshot: SnapshotState;
}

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
    let nestedIn: RegistryFolder | null = null;
    for (const other of folders)
      if (
        other !== folder &&
        folder.path.startsWith(`${other.path}/`) &&
        (nestedIn === null || other.path.length > nestedIn.path.length)
      )
        nestedIn = other;
    return {
      path: folder.path,
      module: folder.module,
      recorded: text === undefined ? null : parseModuleInfo(text).checksum,
      current: folderChecksum(folder.path, files),
      nestedIn: nestedIn?.path ?? null,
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
  return {
    module: info.module,
    path: info.path,
    version,
    latest: newest,
    modified: tracked && info.current !== info.recorded,
    update: newest !== null && tracked && !known ? newest : null,
    tracked,
    nestedIn: info.nestedIn,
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
