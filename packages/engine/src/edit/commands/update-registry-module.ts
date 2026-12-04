// UpdateRegistryModule (F-507, UX-32, IO-32, ADR 0094): a tracked, unmodified registry folder becomes a fresh install of
// a newer release. Replacing files needs no new patch kind: a path in both releases is an `edit`, one only in the old
// folder a `delete`, a new one a `create`. Files outside the folder are never touched.
import type { TextPatch, UpdateRegistryModule } from "@nf-builder/lang-core";
import { registryFoldersOf } from "../../files/registry";
import type { RegistryFolder } from "../../files/types";
import { outermostRegistryFolder } from "../../problems/sections";
import { installChecksum, installFilesAt } from "../../registry/checksum";
import { registryModuleInfo } from "../../registry/status";
import type { EditState } from "../apply";
import { diffText } from "../patches";
import { EditRefusal } from "../refusal";
import { definedNames } from "./insert-registry-module";

const NOTHING = "Nothing was changed.";

/** The folder and the files a fresh install writes there, or throws the refusal the command would give. */
function updateTarget(
  state: EditState,
  command: UpdateRegistryModule,
): { folder: RegistryFolder; files: Map<string, string> } {
  const { model } = state;
  const { bundle } = command;
  const registry = registryFoldersOf(model);
  const folder = registry.find((f) => f.path === command.folder);
  const refuse = (message: string): never => {
    throw new EditRefusal("invalid", `${message} ${NOTHING}`, command.folder);
  };
  if (!folder)
    return refuse(
      `${command.folder} isn't a registry module folder, so there is nothing to update.`,
    );
  const outer = outermostRegistryFolder(folder.path, registry);
  if (outer)
    return refuse(
      `${folder.module} is part of ${outer.module}; it is updated with it.`,
    );
  const info = registryModuleInfo(registry, model).find(
    (i) => i.path === folder.path,
  );
  if (!info || info.recorded === null)
    return refuse(
      `${folder.path} has no .module-info, so local changes can't be ruled out: Update isn't offered.`,
    );
  if (info.current !== info.recorded)
    return refuse(
      `Modified locally: updating ${folder.module} would discard the changes. Make a local copy to keep them.`,
    );
  if (bundle.name !== folder.module)
    return refuse(`The bundle is for ${bundle.name}, not ${folder.module}.`);
  if (installChecksum(bundle) === info.recorded)
    return refuse(`${folder.module} is already at ${bundle.version}.`);
  const files = installFilesAt(bundle, folder.path);
  const main = `${folder.path}/main.nf`;
  const names = definedNames(main, files.get(main) as string, state.parser);
  // an include that was already broken isn't this command's business: only names the old main.nf defined count
  const was = definedNames(
    main,
    model.file(main)?.source.text ?? "",
    state.parser,
  );
  if (names && was) {
    for (const path of model.paths()) {
      if (path.startsWith(`${folder.path}/`)) continue;
      for (const include of model.file(path)?.includes ?? []) {
        if (
          include.kind !== "script" ||
          include.target.kind !== "file" ||
          include.target.path !== `${folder.path}/main.nf`
        )
          continue;
        for (const { entry } of include.entries)
          if (was.has(entry.name.name) && !names.has(entry.name.name))
            return refuse(
              `${bundle.version} of ${folder.module} no longer defines ${entry.name.name}, which is included by ${path}.`,
            );
      }
    }
  }
  return { folder, files };
}

export function updateRegistryModule(
  state: EditState,
  command: UpdateRegistryModule,
): TextPatch[] {
  const { model } = state;
  const { folder, files } = updateTarget(state, command);
  const prefix = `${folder.path}/`;
  const patches: TextPatch[] = [];
  const old = model.allPaths().filter((p) => p.startsWith(prefix));
  for (const path of old) {
    const next = files.get(path);
    if (next === undefined) {
      patches.push({ kind: "delete", path });
      continue;
    }
    if (model.isBinary(path))
      throw new EditRefusal(
        "invalid",
        `${path} is a binary file, and the new release writes it as text. ${NOTHING}`,
        path,
      );
    const edit = diffText(model.file(path)?.source.text ?? "", next);
    if (edit) patches.push({ kind: "edit", path, edits: [edit] });
  }
  const had = new Set(old);
  for (const [path, text] of files)
    if (!had.has(path)) patches.push({ kind: "create", path, text });
  return patches;
}
