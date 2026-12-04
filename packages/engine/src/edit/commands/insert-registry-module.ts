import type { InsertRegistryModule, TextPatch } from "@nf-builder/lang-core";
import { installFilesAt } from "../../registry/checksum";
import { createSourceFile } from "../../source/source-file";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { includeOf } from "../nodes";
import { EditRefusal } from "../refusal";
import { includeInsertion } from "../splice";
import { includableScript } from "./create-definition";

/**
 * Where the pack's include rules look for registry module `module` from the script `caller`, and whether it is a
 * complete folder (main.nf and meta.yml) already. Throws a refusal for a reference the rules don't accept.
 */
export function registryFolderOf(
  state: EditState,
  caller: string,
  module: string,
): { folder: string; main: string; found: boolean; incomplete: string | null } {
  const target = state.model.rules.scriptInclude(
    caller,
    module,
    state.model.tree,
  );
  if (target.kind === "file") {
    return {
      folder: target.path.slice(0, -"/main.nf".length),
      main: target.path,
      found: true,
      incomplete: null,
    };
  }
  if (target.kind !== "missing" || target.path === null)
    throw new EditRefusal(
      "invalid",
      target.kind === "missing"
        ? target.message
        : `${module} isn't a registry module name.`,
      caller,
    );
  const slash = target.path.lastIndexOf("/");
  const folder = target.path.slice(0, slash);
  const prefix = `${folder}/`;
  const others = state.model.paths().some((p) => p.startsWith(prefix));
  return {
    folder,
    main: `${folder}/main.nf`,
    found: false,
    incomplete: others ? folder : null,
  };
}

/** The process, workflow and function names a script defines; null when `text` doesn't parse as a script. */
export function definedNames(
  path: string,
  text: string,
  parser: EditState["parser"],
): Set<string> | null {
  const file = createSourceFile(path, text, parser);
  if (file.language !== "nextflow" || !file.ast) return null;
  const names = new Set<string>();
  for (const item of file.ast.body) {
    const own = (item as { name?: { name?: string } | null }).name?.name;
    const head = (item as { head?: { name?: string | null } | null }).head
      ?.name;
    if (own) names.add(own);
    if (head) names.add(head);
  }
  return names;
}

/** Files and an include for a registry module; see `InsertRegistryModule`. */
export function insertRegistryModule(
  state: EditState,
  command: InsertRegistryModule,
): TextPatch[] {
  const { caller, module, component, alias, bundle } = command;
  const name = alias ?? component;
  if (!isIdentifier(component) || (alias !== null && !isIdentifier(alias)))
    throw new EditRefusal(
      "invalid",
      `"${name}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`,
    );
  const file = includableScript(state, caller);
  const { folder, found, incomplete } = registryFolderOf(state, caller, module);
  if (state.model.lookup(caller, name))
    throw new EditRefusal(
      "invalid",
      `${name} is already defined or included in ${caller}.`,
      caller,
    );
  const creates = new Map<string, string>();
  if (bundle === null) {
    if (!found)
      throw new EditRefusal(
        "invalid",
        incomplete !== null
          ? `${incomplete} exists but isn't a complete registry module. Nothing was changed.`
          : `${module} isn't in the project yet, so it has no bundle to reuse. Nothing was changed.`,
        folder,
      );
  } else {
    if (incomplete !== null)
      throw new EditRefusal(
        "invalid",
        `${incomplete} exists but isn't a complete registry module. Nothing was changed.`,
        folder,
      );
    if (found)
      throw new EditRefusal(
        "invalid",
        `${folder} is already in the project. Reuse it instead of inserting it again.`,
        folder,
      );
    if (bundle.name !== module)
      throw new EditRefusal(
        "invalid",
        `The bundle is for ${bundle.name}, not ${module}. Nothing was changed.`,
      );
    // each folder records where it came from, nested folders first: a folder's checksum covers the ones under it
    for (const [path, text] of installFilesAt(bundle, folder))
      creates.set(path, text);
    const names = definedNames(
      `${folder}/main.nf`,
      creates.get(`${folder}/main.nf`) as string,
      state.parser,
    );
    if (names && !names.has(component))
      throw new EditRefusal(
        "invalid",
        `${module}'s main.nf doesn't define ${component}. Nothing was changed.`,
      );
  }
  const include = includeOf(component, module, alias);
  return [
    ...[...creates].map(
      ([path, text]): TextPatch => ({ kind: "create", path, text }),
    ),
    {
      kind: "edit",
      path: caller,
      edits: [includeInsertion(file, include, state.parser.printer)],
    },
  ];
}
