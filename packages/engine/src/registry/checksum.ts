import { type BundleFiles, MODULE_NAME_PATTERN } from "@nf-builder/lang-core";
import { EditRefusal } from "../edit/refusal";
import { sha256Hex } from "../edit/sha256";

/** Top-level entries Nextflow's install doesn't write (ModuleStorage.isExcludedEntry): tests and nested modules. */
const excluded = (path: string): boolean =>
  path === "tests" ||
  path.startsWith("tests/") ||
  path === "modules" ||
  path.startsWith("modules/");

function checkPath(path: string, where: string): void {
  const bad = (why: string) =>
    new EditRefusal(
      "invalid",
      `${where} has a file named "${path}", which ${why}. Nothing was changed.`,
    );
  if (path === "" || path.startsWith("/")) throw bad("isn't a relative path");
  if (path.includes("\\") || path.includes("\0"))
    throw bad("has a backslash or a NUL");
  const segments = path.split("/");
  if (segments.some((s) => s === "" || s === "." || s === ".."))
    throw bad("has an empty, . or .. segment");
  if (segments.at(-1) === MODULE_INFO)
    throw bad("is a name the builder writes itself");
}

export const MODULE_INFO = ".module-info";
const utf8 = new TextEncoder();

const under = (folder: string, path: string): string =>
  folder === "" ? path : `${folder}/${path}`;

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++)
    if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number);
  return a.length - b.length;
}

/**
 * The checksum Nextflow's `nextflow module install` records for a folder (ModuleChecksum.computeDirectory, ADR 0088):
 * the SHA-256 of every file under `folder` ("" is the root of `files`) except the `.module-info` files, in order of the
 * UTF-8 bytes of the relative path, each as its path then its bytes.
 */
export function folderChecksum(
  folder: string,
  files: ReadonlyMap<string, string | Uint8Array>,
): string {
  const prefix = folder === "" ? "" : `${folder}/`;
  const entries = [...files]
    .filter(
      ([path]) =>
        path.startsWith(prefix) &&
        path.slice(path.lastIndexOf("/") + 1) !== MODULE_INFO,
    )
    .map(([path, text]) => ({
      path: utf8.encode(path.slice(prefix.length)),
      text,
    }))
    .sort((a, b) => compareBytes(a.path, b.path));
  return sha256Hex(
    entries.flatMap((e) => [
      e.path,
      typeof e.text === "string" ? utf8.encode(e.text) : e.text,
    ]),
  );
}

/** The text of a `.module-info` for `checksum`, as Nextflow writes it (the Java properties file has no date line). */
const moduleInfoText = (checksum: string): string =>
  `checksum=${checksum}\nregistryUrl=https\\://registry.nextflow.io/api\n`;

/** Reads a `.module-info`: the recorded checksum and registry URL, null where absent. */
export function parseModuleInfo(text: string): {
  checksum: string | null;
  registryUrl: string | null;
} {
  const out = {
    checksum: null as string | null,
    registryUrl: null as string | null,
  };
  for (const line of text.split(/\r?\n/)) {
    const eq = line.indexOf("=");
    if (eq < 0 || line.startsWith("#") || line.startsWith("!")) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).replace(/\\(.)/g, "$1");
    if (key === "checksum") out.checksum = value;
    else if (key === "registryUrl") out.registryUrl = value;
  }
  return out;
}

/**
 * Writes one bundle's installed files at `folder` into `out` and, nested, those of every bundle it requires. Returns
 * the folders written, nested ones first. Throws a refusal for a bundle Nextflow wouldn't find or that we can't write.
 */
export function collectBundle(
  bundle: BundleFiles,
  folder: string,
  out: Map<string, string>,
): string[] {
  const folders: string[] = [];
  const walk = (b: BundleFiles, at: string): void => {
    const here = `${b.name} ${b.version}`;
    const kept = b.files.filter((f) => {
      checkPath(f.path, here);
      return !excluded(f.path);
    });
    for (const f of kept)
      if ("base64" in f)
        throw new EditRefusal(
          "invalid",
          `${b.name} can't be inserted yet: ${f.path} isn't text, and binary files in projects aren't supported yet (F-407). Nothing was changed.`,
        );
    const paths = new Set(kept.map((f) => f.path));
    if (!paths.has("main.nf") || !paths.has("meta.yml"))
      throw new EditRefusal(
        "invalid",
        `${here} has no main.nf and meta.yml, so Nextflow wouldn't find it. Nothing was changed.`,
      );
    for (const f of kept) {
      const path = under(at, f.path);
      if (out.has(path))
        throw new EditRefusal(
          "invalid",
          `${here} would write ${path} twice. Nothing was changed.`,
          path,
        );
      out.set(path, (f as { text: string }).text);
    }
    for (const r of b.requires) {
      if (!MODULE_NAME_PATTERN.test(r.name))
        throw new EditRefusal(
          "invalid",
          `${here} requires "${r.name}", which isn't a registry module name. Nothing was changed.`,
        );
      walk(r, under(at, `modules/${r.name}`));
    }
    folders.push(at);
  };
  walk(bundle, folder);
  return folders;
}

/** Adds each folder's `.module-info` to `files`, nested folders first: a folder's checksum covers the ones under it. */
export function addModuleInfos(
  files: Map<string, string>,
  folders: readonly string[],
): void {
  for (const f of folders)
    files.set(under(f, MODULE_INFO), moduleInfoText(folderChecksum(f, files)));
}

/** Every file a fresh install of `bundle` writes at `folder` ("" is the project root), `.module-info` files included. */
export function installFilesAt(
  bundle: BundleFiles,
  folder: string,
): Map<string, string> {
  const files = new Map<string, string>();
  addModuleInfos(files, collectBundle(bundle, folder, files));
  return files;
}

/** Every file a fresh install of `bundle` writes, by path relative to its folder, `.module-info` files included. */
export const installFiles = (
  bundle: BundleFiles,
): ReadonlyMap<string, string> => installFilesAt(bundle, "");

/** The checksum a fresh install of `bundle` would record for its folder. */
export const installChecksum = (bundle: BundleFiles): string =>
  folderChecksum("", installFiles(bundle));
