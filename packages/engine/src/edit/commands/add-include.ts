import type {
  AddInclude,
  ScriptSourceFile,
  TextPatch,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { isIdentifier, resolveSource } from "../names";
import { includeOf } from "../nodes";
import { EditRefusal } from "../refusal";
import { includeInsertion } from "../splice";
import { includableScript } from "./create-definition";

/** `include { workflow as NAME }` names a pipeline (F-314): it needs an alias, and typed code on both sides. */
function checkPipeline(
  state: EditState,
  command: AddInclude,
  caller: ScriptSourceFile,
  path: string,
): void {
  const refuse = (why: string) =>
    new EditRefusal("invalid", why, command.caller);
  if (command.alias === null)
    throw refuse(
      "A pipeline is included as `workflow as NAME`; give it a name.",
    );
  const source = state.model.file(path)?.source;
  const entry =
    source?.language === "nextflow" &&
    source.ast?.body.some((i) => i.kind === "Workflow" && i.name === null);
  if (!entry)
    throw refuse(`${path} has no entry workflow, so it isn't a pipeline.`);
  if (!caller.ast?.typesEnabled || !source?.ast?.typesEnabled)
    throw refuse(
      "Including a pipeline needs typed code (nextflow.enable.types = true) in both scripts.",
    );
}

/** The checks of `paramsAlias` that need no source: the name, the pipeline form, and a free binding (F-414). */
function checkParamsAlias(state: EditState, command: AddInclude): void {
  const { caller, name, alias, source, paramsAlias } = command;
  const refuse = (why: string) => new EditRefusal("invalid", why, caller);
  if (name !== "workflow")
    throw refuse("A params type is included together with `workflow as NAME`.");
  if (paramsAlias === undefined || !/^[A-Z][A-Za-z0-9_]*$/.test(paramsAlias))
    throw refuse("A params type starts with a capital letter.");
  if (paramsAlias === alias || state.model.lookup(caller, paramsAlias))
    throw refuse(
      `${paramsAlias} is already defined or included in ${caller}. Pick another name.`,
    );
  if (source.startsWith("plugin/"))
    throw refuse("A plugin has no params block to include.");
}

/**
 * Adds `include { name as alias } from 'source'` to the caller as a statement of its own, after the last include (F-310,
 * AR-21). Refuses a name or alias the caller already binds and a source that isn't a file of the project.
 */
export function addInclude(state: EditState, command: AddInclude): TextPatch[] {
  const { caller, name, alias, source, paramsAlias } = command;
  const file = includableScript(state, caller);
  if (paramsAlias !== undefined) checkParamsAlias(state, command);
  for (const id of alias === null ? [name] : [name, alias])
    if (!isIdentifier(id))
      throw new EditRefusal(
        "invalid",
        `"${id}" isn't a valid name. Use letters, digits and underscores, starting with a letter or underscore.`,
        caller,
      );
  const bound = alias ?? name;
  if (state.model.lookup(caller, bound))
    throw new EditRefusal(
      "invalid",
      `${bound} is already defined or included in ${caller}. Pick another name.`,
      caller,
    );
  // a plugin's functions come from `plugin/<id>`, which is no file (F-314)
  if (source.startsWith("plugin/")) {
    if (!/^plugin\/[A-Za-z0-9._-]+$/.test(source))
      throw new EditRefusal(
        "invalid",
        `${source} isn't a plugin source. Use plugin/<id>.`,
        caller,
      );
    return [
      {
        kind: "edit",
        path: caller,
        edits: [
          includeInsertion(
            file,
            includeOf(name, source, alias),
            state.parser.printer,
          ),
        ],
      },
    ];
  }
  const path = resolveSource(caller, source);
  if (path === null)
    throw new EditRefusal(
      "invalid",
      `${source} points outside the project, so it can't be included.`,
      caller,
    );
  if (!state.model.paths().includes(path))
    throw new EditRefusal(
      "invalid",
      `There is no file ${path} to include ${name} from.`,
      caller,
    );
  if (name === "workflow") checkPipeline(state, command, file, path);
  if (
    paramsAlias !== undefined &&
    !state.model.file(path)?.declarations.get("params")?.pipeline
  )
    throw new EditRefusal(
      "invalid",
      `${path} has no params block, so there is no params type to include.`,
      caller,
    );
  const include = includeOf(
    name,
    source,
    alias,
    paramsAlias === undefined ? [] : [{ name: "params", alias: paramsAlias }],
  );
  return [
    {
      kind: "edit",
      path: caller,
      edits: [includeInsertion(file, include, state.parser.printer)],
    },
  ];
}
