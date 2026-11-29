import type { PackLints } from "@nf-builder/lang-core";
import { advise } from "./advice.ts";
import {
  callArity,
  duplicateCall,
  nullArgument,
  unusedOutput,
} from "./calls.ts";
import { CODES } from "./codes.ts";
import { configUnknownOption } from "./config.ts";
import {
  deprecatedChannel,
  deprecatedDirective,
  deprecatedShell,
  deprecatedWhen,
  implicitIt,
} from "./deprecated.ts";
import {
  undocumentedParam,
  undocumentedPort,
  undocumentedProcess,
  undocumentedWorkflow,
} from "./docs.ts";
import {
  legacyParams,
  legacyProcess,
  legacyWorkflow,
  paramsOutsideEntry,
  publishDir,
  tupleWhereRecord,
} from "./legacy.ts";
import {
  agentOutput,
  configIncludePlacement,
  duplicateName,
  featureFlag,
  includeAlias,
  pipelineIncludeTypes,
} from "./names.ts";
import { tupleArity, tupleArityOf } from "./tuples.ts";
import {
  missingType,
  publishTypeIgnored,
  typedProcessOutputs,
} from "./typed.ts";
import { connection, multipleChannels, typeMismatch } from "./types.ts";
import { undefinedName } from "./undefined.ts";

/** The pack's lints (F-112): one lazy chunk, loaded through `LanguagePack.loadLints`. */
export const lints: PackLints = {
  codes: CODES,
  rules: [
    deprecatedWhen,
    deprecatedShell,
    deprecatedChannel,
    implicitIt,
    deprecatedDirective,
    legacyProcess,
    legacyWorkflow,
    legacyParams,
    paramsOutsideEntry,
    tupleWhereRecord,
    publishDir,
    missingType,
    typedProcessOutputs,
    publishTypeIgnored,
    featureFlag,
    pipelineIncludeTypes,
    configIncludePlacement,
    configUnknownOption,
    agentOutput,
    includeAlias,
    duplicateName,
    callArity,
    nullArgument,
    duplicateCall,
    unusedOutput,
    typeMismatch,
    multipleChannels,
    tupleArity,
    undocumentedProcess,
    undocumentedWorkflow,
    undocumentedPort,
    undocumentedParam,
    undefinedName,
  ],
  advise,
  connection,
  tupleArity: tupleArityOf,
};
