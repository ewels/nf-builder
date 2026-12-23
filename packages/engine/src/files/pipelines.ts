// The folders of included pipelines (F-721): their samplesheet schemas are theirs, not the project's.
import type { ProjectModel } from "../model/project";
import { folderOf } from "./paths";

/** Folders of included pipelines: the target's folder of every include entry with `pipeline: true` (never the root), and each `pipelines/<name>/` that holds a `main.nf` (ADR 0128). */
export function pipelineFolders(model: ProjectModel): readonly string[] {
  const out = new Set<string>();
  for (const path of model.paths()) {
    const vendored = /^(pipelines\/[^/]+)\/main\.nf$/.exec(path)?.[1];
    if (vendored !== undefined) out.add(vendored);
    for (const include of model.file(path)?.includes ?? []) {
      if (include.kind !== "script" || include.target.kind !== "file") continue;
      const folder = folderOf(include.target.path);
      if (folder !== "" && include.entries.some((e) => e.pipeline))
        out.add(folder);
    }
  }
  return [...out].sort();
}
