import type {
  BundleFiles,
  InsertRegistryModule,
  TextPatch,
} from "@nf-builder/lang-core";
import { createSourceFile } from "../../source/source-file";
import type { EditState } from "../apply";
import { isIdentifier } from "../names";
import { includeOf } from "../nodes";
import { EditRefusal } from "../refusal";
import { includeInsertion } from "../splice";
import { includableScript } from "./create-definition";

/** Top-level entries Nextflow's install doesn't write (ModuleStorage.isExcludedEntry): tests and nested modules. */
const excluded = (path: string): boolean =>
  path === "tests" ||
  path.startsWith("tests/") ||
  path === "modules" ||
  path.startsWith("modules/");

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
  if (segments.at(-1) === ".module-info")
    throw bad("is a name the builder writes itself");
}

/** Creates for one bundle at `folder` and, nested, for every bundle it requires. */
function bundlePatches(
  state: EditState,
  bundle: BundleFiles,
  folder: string,
  out: Map<string, string>,
): void {
  const here = `${bundle.name} ${bundle.version}`;
  const kept = bundle.files.filter((f) => {
    checkPath(f.path, here);
    return !excluded(f.path);
  });
  for (const f of kept)
    if ("base64" in f)
      throw new EditRefusal(
        "invalid",
        `${bundle.name} can't be inserted yet: ${f.path} isn't text, and binary files in projects aren't supported yet (F-407). Nothing was changed.`,
      );
  const paths = new Set(kept.map((f) => f.path));
  if (!paths.has("main.nf") || !paths.has("meta.yml"))
    throw new EditRefusal(
      "invalid",
      `${here} has no main.nf and meta.yml, so Nextflow wouldn't find it. Nothing was changed.`,
    );
  const prefix = `${folder}/`;
  if (state.model.paths().some((p) => p.startsWith(prefix)))
    throw new EditRefusal(
      "invalid",
      `${folder} exists but isn't a complete registry module. Nothing was changed.`,
      folder,
    );
  for (const f of kept) {
    const path = `${folder}/${f.path}`;
    if (out.has(path))
      throw new EditRefusal(
        "invalid",
        `${here} would write ${path} twice. Nothing was changed.`,
        path,
      );
    out.set(path, (f as { text: string }).text);
  }
  for (const r of bundle.requires)
    bundlePatches(state, r, `${folder}/modules/${r.name}`, out);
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
    bundlePatches(state, bundle, folder, creates);
    const main = createSourceFile(
      `${folder}/main.nf`,
      creates.get(`${folder}/main.nf`) as string,
      state.parser,
    );
    if (main.language === "nextflow" && main.ast) {
      const names = new Set<string>();
      for (const item of main.ast.body) {
        const own = (item as { name?: { name?: string } | null }).name?.name;
        const head = (item as { head?: { name?: string | null } | null }).head
          ?.name;
        if (own) names.add(own);
        if (head) names.add(head);
      }
      if (!names.has(component))
        throw new EditRefusal(
          "invalid",
          `${module}'s main.nf doesn't define ${component}. Nothing was changed.`,
        );
    }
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
