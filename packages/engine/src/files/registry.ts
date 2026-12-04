// Registry module folders (UX-16, AR-03, ADR 0034): found with the pack's own include rules, so nested vendoring and the
// main.nf plus meta.yml requirement match what a script's include resolves.
import type { IncludeRules, ProjectTree } from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import type { RegistryFolder } from "./types";

/**
 * A folder `D` holding `meta.yml` is a registry folder when some split `D = B/modules/R` makes `scriptInclude` resolve
 * reference `R` from a script in `B` to `D/main.nf`. A folder `subworkflows/<scope>/<name>/` with `main.nf` and `meta.yml`
 * is one too, as the registry's subworkflows are laid out. The `local` scope is our own convention (CreateProcess and
 * CreateWorkflow write there) and is never a registry module.
 */
export function registryFolders(
  paths: readonly string[],
  includes: IncludeRules,
  tree: ProjectTree,
): readonly RegistryFolder[] {
  const out: RegistryFolder[] = [];
  const files = new Set(paths);
  for (const path of paths) {
    if (path !== "meta.yml" && !path.endsWith("/meta.yml")) continue;
    const dir = path.slice(0, -"meta.yml".length - 1);
    if (dir === "") continue;
    const segments = dir.split("/");
    let found = false;
    for (let i = segments.length - 2; i >= 0; i--) {
      if (segments[i] !== "modules") continue;
      const base = segments.slice(0, i).join("/");
      const reference = segments.slice(i + 1).join("/");
      if (segments[i + 1] === "local") continue;
      const target = includes.scriptInclude(
        base === "" ? "main.nf" : `${base}/main.nf`,
        reference,
        tree,
      );
      if (
        target.kind === "file" &&
        target.path === `${dir}/main.nf` &&
        target.module === reference
      ) {
        out.push({ path: dir, module: reference });
        found = true;
        break;
      }
    }
    // nf-core-tools lays a subworkflow out as subworkflows/<scope>/<name>/ with the same two files (F-504, ADR 0088)
    if (
      !found &&
      segments[0] === "subworkflows" &&
      segments.length >= 3 &&
      segments[1] !== "local" &&
      files.has(`${dir}/main.nf`)
    )
      out.push({ path: dir, module: segments.slice(1).join("/") });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const memo = new WeakMap<
  ProjectModel,
  { key: string; folders: readonly RegistryFolder[] }
>();

/**
 * The registry folders of a model, kept while its set of paths is unchanged: folders depend on paths only, and every
 * edit asks (F-506, QA-04).
 */
export function registryFoldersOf(
  model: ProjectModel,
): readonly RegistryFolder[] {
  const paths = model.paths();
  const key = paths.join("\n");
  const hit = memo.get(model);
  if (hit?.key === key) return hit.folders;
  const folders = registryFolders(paths, model.rules, model.tree);
  memo.set(model, { key, folders });
  return folders;
}
