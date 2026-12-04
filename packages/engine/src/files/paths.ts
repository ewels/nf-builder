// Path rules and helpers for the Files view and the CreateFile command (UX-16, F-210). Pure.
import { type ProjectTree, projectPathProblem } from "@nf-builder/lang-core";
import { FileTree } from "../model/tree";
import type { ReadOnlyReason, RegistryFolder } from "./types";

/** The folder nf-builder writes itself (the layout sidecar, F-207). */
export const MANAGED_DIR = ".nf-builder";

export const isManagedPath = (path: string): boolean =>
  path === MANAGED_DIR || path.startsWith(`${MANAGED_DIR}/`);

/** Why `path` can't be edited, given the project's registry folders (F-506, FI-22). */
export const readOnlyReason = (
  path: string,
  registry: readonly RegistryFolder[] = [],
): ReadOnlyReason | null =>
  isManagedPath(path)
    ? "managed"
    : registry.some((f) => path.startsWith(`${f.path}/`))
      ? "registry"
      : null;

/** A tree over `paths`, for the checks below. */
export const projectTreeOf = (paths: Iterable<string>): ProjectTree =>
  new FileTree(paths);

/** The last segment of `path`. */
export const baseName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

/** The folder holding `path`: "" for a top-level file. */
export const folderOf = (path: string): string => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};

/** The folders above `path`, outermost first: "a/b/c.nf" gives "a", "a/b". */
export function ancestorsOf(path: string): readonly string[] {
  const parts = path.split("/");
  const out: string[] = [];
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join("/"));
  return out;
}

/** `name` inside `folder` ("" is the project root). */
export const joinFolder = (folder: string, name: string): string =>
  folder === "" ? name : `${folder}/${name}`;

/** Why `path` can't be a new file or folder, in words for the dialog; null when it can. */
export function newPathProblem(path: string, tree: ProjectTree): string | null {
  const problem = projectPathProblem(path);
  if (problem !== null) return `"${path}" isn't a valid path (${problem}).`;
  if (isManagedPath(path))
    return `nf-builder keeps ${MANAGED_DIR}/ up to date itself. Choose another folder.`;
  for (const ancestor of ancestorsOf(path))
    if (tree.isFile(ancestor))
      return `${ancestor} is a file, so it can't hold ${path.slice(ancestor.length + 1)}.`;
  if (tree.isFile(path)) return `${path} already exists.`;
  if (tree.isDirectory(path))
    return `There is already a folder called ${path}.`;
  return null;
}

/** As `newPathProblem` for a folder; a trailing `/` is ignored. */
export function newFolderProblem(
  folder: string,
  tree: ProjectTree,
): string | null {
  return newPathProblem(
    folder.endsWith("/") ? folder.slice(0, -1) : folder,
    tree,
  );
}

/** The one file that holds the pipeline's entry workflow (ADR 0068). */
export const ROOT_SCRIPT = "main.nf";

/**
 * Why `path` can't be renamed, moved or deleted, in words for a toast or a disabled menu item; null when it can
 * (F-313, ADR 0075). `.nf-builder/` is managed, the root `main.nf` holds the entry workflow, and a registry module
 * folder, its contents and any folder holding one can't be renamed or moved (F-506: every other write inside one is refused by the registry guard, ADR 0091).
 */
export function protectedPathReason(
  path: string,
  registry: readonly RegistryFolder[],
  action: "rename" | "move" | "delete",
  newPath?: string,
): string | null {
  if (isManagedPath(path))
    return `nf-builder keeps ${MANAGED_DIR}/ up to date itself.`;
  if (path === ROOT_SCRIPT)
    return `${ROOT_SCRIPT} holds the pipeline's entry workflow.`;
  if (action === "delete") return null;
  for (const folder of registry) {
    if (newPath?.startsWith(`${folder.path}/`))
      return `${newPath} is inside the registry module ${folder.module}, so nothing can be moved there.`;
    if (
      path === folder.path ||
      path.startsWith(`${folder.path}/`) ||
      folder.path.startsWith(`${path}/`)
    )
      return `${path} is, or holds, the registry module ${folder.module}, so it can't be ${action === "rename" ? "renamed" : "moved"}.`;
  }
  return null;
}
