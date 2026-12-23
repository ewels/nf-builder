// Labels for undo steps (F-209): British English, sentence case. Steps keep labels, not commands, because a
// ReplaceFileText command would duplicate a whole file.
import type { ConfigContext, EditCommand } from "@nf-builder/lang-core";
import { declarationNoun } from "../form/form-command";

/** ` for withLabel: big_mem in profile test`: where a config command acts. */
function where(context: ConfigContext): string {
  const selector = context.selector
    ? ` for ${context.selector.kind}: ${context.selector.pattern}`
    : "";
  return `${selector}${context.profile === null ? "" : ` in profile ${context.profile}`}`;
}

export function commandLabel(command: EditCommand): string {
  switch (command.kind) {
    case "createProcess":
      return `Create process ${command.name}`;
    case "createWorkflow":
      return `Create workflow ${command.name}`;
    case "addTake":
      return `Add take ${command.name} to ${command.target.workflow ?? "the entry workflow"}`;
    case "addEmit":
      return `Add emit ${command.name} to ${command.target.workflow ?? "the entry workflow"}`;
    case "addCall":
      return `Add call to ${command.callee}`;
    case "addStatements":
      return "Add statements";
    case "connect":
      return "Connect";
    case "disconnect":
      return "Disconnect";
    case "deleteNode":
      return "Delete node";
    case "deleteNodes":
      return command.nodes.length === 1
        ? "Delete node"
        : `Delete ${command.nodes.length} nodes`;
    case "renameDeclaration":
      return `Rename ${command.name} to ${command.newName}`;
    case "replaceFileText":
      return `Edit ${command.path}`;
    case "setConfigOption":
      return `Set ${command.option.join(".")}${where(command.context)}`;
    case "removeConfigOption":
      return `Remove ${command.option.join(".")}${where(command.context)}`;
    case "addConfigBlock":
      if (command.scope.length > 0)
        return `Add ${command.scope.join(".")}${where(command.context)}`;
      return command.context.selector
        ? `Add selector ${command.context.selector.kind}: ${command.context.selector.pattern}${where({ ...command.context, selector: null })}`
        : `Add profile ${command.context.profile}`;
    case "addConfigPlugin":
      return `Add plugin ${command.id}`;
    case "removeConfigPlugin":
      return `Remove plugin ${command.id}`;
    case "addInclude":
      return command.alias === null
        ? `Include ${command.name}`
        : `Include ${command.name} as ${command.alias}`;
    case "createFile":
      return `Create ${command.path}`;
    case "updateDeclaration":
      return `Edit ${declarationNoun(command.form.kind)} ${command.name}`;
    case "replaceDeclaration": {
      // the kind is the text's keyword, after its comments
      const keyword = /^\s*(process|workflow)\b/.exec(
        command.text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*/g, ""),
      )?.[1];
      const name = command.at.kind === "declaration" ? command.at.name : "";
      return keyword ? `Edit ${keyword} ${name}` : `Edit ${name}`;
    }
    case "removeTake":
      return `Remove take ${command.name} from ${command.target.workflow ?? "the entry workflow"}`;
    case "removeEmit":
      return `Remove emit ${command.name} from ${command.target.workflow ?? "the entry workflow"}`;
    case "moveFile": {
      const slash = command.newPath.lastIndexOf("/");
      const sameFolder =
        command.path.slice(0, command.path.lastIndexOf("/") + 1) ===
        command.newPath.slice(0, slash + 1);
      return sameFolder
        ? `Rename ${command.path} to ${command.newPath.slice(slash + 1)}`
        : `Move ${command.path} to ${command.newPath}`;
    }
    case "deleteFile":
      return `Delete ${command.path}`;
    case "addFactory":
      return `Add factory channel.${command.factory}`;
    case "createRecord":
      return `Create ${command.type} ${command.name}`;
    case "createFunction":
      return `Create function ${command.name}`;
    case "updateSchema":
      return "Edit nextflow_schema.json";
    case "updateSamplesheetSchema":
      return `Edit ${command.path}`;
    case "createSamplesheet":
      return `Add samplesheet ${command.path}`;
    case "linkSamplesheet":
      return `Link ${command.path} to --${command.param}`;
    case "unlinkSamplesheet":
      return `Unlink the samplesheet of --${command.param}`;
    case "updateParams": {
      const added = command.params.find((p) => p.origin === null);
      return added ? `Add param ${added.name}` : "Update params";
    }
    case "updateOutputs": {
      const added = command.outputs.find((o) => o.origin === null);
      return added ? `Add output ${added.name}` : "Update outputs";
    }
    case "createAgent":
      return `Create agent ${command.name}`;
    case "insertOperator":
      return `Insert ${command.operator}`;
    case "updateStatement":
      return command.form.kind === "factory"
        ? "Edit channel factory"
        : "Edit operator chain";
    case "updateInclude":
      return "Edit include";
    case "migrateProcess":
      return `Migrate ${command.name} to typed`;
    case "insertRegistryModule":
      return `Insert module ${command.module}`;
    case "makeLocalCopy":
      return `Make local copy of ${command.folder}`;
    case "setModuleSpecField":
      return "Edit meta.yml";
    case "updateModuleSpec":
      return "Update meta.yml from process";
    case "updateRegistryModule":
      return `Update module ${command.bundle.name} to ${command.bundle.version}`;
    case "addDocsPublishing":
      return "Add docs publishing";
    case "addMetroMap":
      return "Add metro map";
    case "regenerateMetroMap":
      return "Regenerate metro map";
    case "updateMetroMap": {
      const changed = (["title", "style", "legend", "line"] as const).filter(
        (key) => command[key] !== undefined,
      );
      return `Change metro map ${changed.length === 1 ? changed[0] : "settings"}`;
    }
    case "addIncludeConfig":
      return `Include config ${command.source}`;
    case "importFolder":
      return `Import ${command.folder}`;
    case "editDocs": {
      const { target } = command;
      if (target.kind === "schema") return "Describe the pipeline";
      // the service names a group by its title, which only the project knows
      if (target.kind === "group") return `Describe ${target.key}`;
      if (target.kind === "param") return `Describe --${target.name}`;
      return `Describe ${target.name ?? "the entry workflow"}`;
    }
  }
}
