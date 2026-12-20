import type { AddIncludeConfig, TextPatch } from "@nf-builder/lang-core";
import { stringLiteral } from "../../config/values";
import type { EditState } from "../apply";
import { configInclude } from "../config/nodes";
import { insertStatement } from "../config/splice";
import { EditRefusal } from "../refusal";
import { append, configFile } from "./config";

/** Appends `includeConfig '<source>'` to a config file (F-414, AR-21, ADR 0128). */
export function addIncludeConfig(
  state: EditState,
  command: AddIncludeConfig,
): TextPatch[] {
  const { path, source } = command;
  const file = configFile(state, path);
  const refuse = (why: string) => new EditRefusal("invalid", why, path);
  if (
    source === "" ||
    /["'`$\\\r\n]|:\/\//.test(source) ||
    source.startsWith("/")
  )
    throw refuse(
      `${JSON.stringify(source)} isn't a plain relative path, so it can't be included. Nothing was changed.`,
    );
  const target = state.model.rules.configInclude(
    path,
    stringLiteral(source),
    state.model.tree,
  );
  if (
    target.kind !== "file" ||
    state.model.file(target.path)?.source.language !== "config"
  )
    throw refuse(
      `${source} isn't a config file of the project, so it can't be included. Nothing was changed.`,
    );
  const included = state.model
    .file(path)
    ?.includes.some(
      (i) =>
        i.kind === "config" &&
        i.target.kind === "file" &&
        i.target.path === target.path,
    );
  if (included)
    throw refuse(
      `${path} already includes ${target.path}. Nothing was changed.`,
    );
  const last = file.ast.statements[file.ast.statements.length - 1];
  const lastIsInclude = last?.kind === "ConfigInclude";
  return [
    {
      kind: "edit",
      path,
      edits: [
        insertStatement(
          file,
          state.parser,
          configInclude(source),
          append(null, [], !lastIsInclude),
        ),
      ],
    },
  ];
}
