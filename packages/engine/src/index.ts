export type {
  AddCall,
  AddConfigBlock,
  AddConfigPlugin,
  AddEmit,
  AddInclude,
  AddTake,
  Callee,
  CallNode,
  ChainForm,
  ChainNode,
  ChainStep,
  ChainStepRow,
  CodeNode,
  CodeRow,
  CommandResult,
  ConfigContext,
  ConfigSelectorRef,
  ConfigSourceFile,
  ConfigValue,
  ConfigValueKind,
  Connect,
  CreateProcess,
  CreateSamplesheet,
  CreateWorkflow,
  Dataflow,
  DeclarationForm,
  DeleteNode,
  DeleteNodes,
  Diagnostic,
  DiagnosticCode,
  DirectiveChoice,
  DirectiveRow,
  Disconnect,
  DocsTarget,
  EditCommand,
  EditDocs,
  EmitNode,
  EmitRow,
  FactoryArgRow,
  FactoryForm,
  FactoryNode,
  FieldProblem,
  FileText,
  FlowType,
  FormAddress,
  FormChoices,
  FormField,
  FormSection,
  FunctionForm,
  FunctionParamRow,
  GraphEdge,
  GraphNode,
  GraphNodeKind,
  IncludeEntryRow,
  IncludeForm,
  IncludeTarget,
  InputRow,
  LegacyInputRow,
  LegacyOutputRow,
  LegacyProcessForm,
  LinkSamplesheet,
  LintContext,
  LintRule,
  MetroLegend,
  MetroStyle,
  NodeKey,
  NodeKeyLocal,
  OutputFormRow,
  OutputNode,
  OutputRow,
  OutputsForm,
  PackLints,
  PaletteCategoryId,
  PaletteIcon,
  PaletteView,
  PaletteViewCategory,
  PaletteViewItem,
  ParamFormRow,
  ParamsForm,
  ParamsNode,
  ParseProblem,
  ParseStatus,
  PlainSourceFile,
  Port,
  PortRef,
  Projection,
  QualifiedItem,
  QuickFix,
  RecordFieldRow,
  RecordForm,
  RecordInputField,
  RecordOutputField,
  RefusalCode,
  RemoveConfigOption,
  RemoveConfigPlugin,
  RenameDeclaration,
  ReplaceDeclaration,
  ReplaceFileText,
  SamplesheetColumn,
  SamplesheetForm,
  SamplesheetLinkView,
  SamplesheetParamView,
  SamplesheetRow,
  SamplesheetsView,
  SchemaForm,
  SchemaFormat,
  SchemaGroupRow,
  SchemaOffer,
  SchemaParamRow,
  SchemaScalar,
  SchemaType,
  SchemaView,
  ScriptSourceFile,
  SetConfigOption,
  SetModuleSpecField,
  SourceFile,
  SourceLanguage,
  SourceParser,
  SpecJson,
  SpecPointer,
  StageChoice,
  StageRow,
  TakeNode,
  TakeRow,
  TextEdit,
  TextPatch,
  TopicRow,
  TypedProcessForm,
  TypeExpr,
  UnlinkSamplesheet,
  UpdateDeclaration,
  UpdateInclude,
  UpdateMetroMap,
  UpdateModuleSpec,
  UpdateSamplesheetSchema,
  UpdateSchema,
  UpdateStatement,
  ValueMode,
  WorkflowForm,
  WorkflowRef,
  WorkflowTarget,
} from "@nf-builder/lang-core";
// paths that clash in an export (F-404): the page reads them through the engine package, which owns the lang-core dependency
// a description as a doc comment gives it back (F-726): the docs editors send and compare it
export {
  exportClashes,
  formName,
  normaliseDocText,
} from "@nf-builder/lang-core";
export type {
  CanvasAppearance,
  CanvasEdgeView,
  CanvasNodeView,
  CanvasPortView,
  CanvasView,
  CanvasViewOptions,
  EdgeDataflow,
} from "./canvas";
export {
  CANVAS_METRICS,
  canvasView,
  nodeSourceRanges,
  portY,
} from "./canvas";
export { isEmptyWorkflow } from "./canvas/empty";
export { edgeMismatches } from "./canvas/mismatch";
export { copyReason } from "./clipboard/fragment";
export * from "./config";
export { nodeView } from "./details/node-view";
export { detailsStatus } from "./details/status";
export { workflowSuggestions } from "./details/suggestions";
export { workflowSummary } from "./details/summary";
export type {
  DeclarationDetails,
  DetailRow,
  NodeDetails,
  NodeView,
  OperatorDetail,
  OutlineItem,
  PortConnection,
  PortDetail,
  Preview,
  SummaryCall,
  SummaryCoverage,
  SummaryModule,
  SummaryPort,
  WorkflowSummary,
} from "./details/types";
export {
  compareDiagnostics,
  countDiagnostics,
  createDiagnoser,
  type Diagnoser,
  type DiagnoserOptions,
  type DiagnosticCounts,
} from "./diagnostics/diagnose";
export type { DraftCallProblem, DraftLints } from "./diagnostics/draft";
export { loadLints } from "./diagnostics/lints";
export { applyTextEdits } from "./diagnostics/text-edits";
export { lineDiff } from "./diff/line-diff";
export type {
  DocsDeclaration,
  DocsField,
  DocsGroup,
  DocsParam,
  DocsPlace,
  DocsRow,
  DocsSpan,
  DocsView,
} from "./docs-view/types";
export { docsView } from "./docs-view/view";
export {
  applyCommand,
  commit,
  createEditState,
  type EditState,
} from "./edit/apply";
export { type ConnectChoice, connectChoices } from "./edit/connect-choices";
export {
  type ConnectionStatus,
  type ConnectionTarget,
  connectionTargets,
} from "./edit/connection-targets";
export { isIdentifier } from "./edit/names";
export { applyPatches, PatchError } from "./edit/patches";
export {
  type PortDropPlan,
  type PortDropRequest,
  portDropPlan,
} from "./edit/port-drop";
export type {
  RegistryInsertPlanBody,
  RegistryInsertRequest,
} from "./edit/registry-insert-plan";
export { planAdd } from "./files/add";
export {
  ancestorsOf,
  baseName,
  folderOf,
  isManagedPath,
  joinFolder,
  newFolderProblem,
  newPathProblem,
  projectTreeOf,
  protectedPathReason,
  readOnlyReason,
} from "./files/paths";
export { fileSearchRows } from "./files/search";
export {
  fileTreeRows,
  folderSet,
} from "./files/tree";
export type {
  AddConflict,
  FileTreeRow,
  ReadOnlyReason,
} from "./files/types";
export {
  declarationNoun,
  formCommand,
  formHeading,
  formTitle,
} from "./form/form-command";
export { formChanged } from "./form/form-diff";
export { keptOutput } from "./form/kept-output";
export type { MigrationInput } from "./form/migrate";
export { type PopupTarget, popupTarget } from "./form/popup-target";
export { legacyDeclared, legacyInputName } from "./form/read-legacy";
export { retypeOutput, stringHint, switchMode } from "./form/value-mode";
export {
  EMPTY_HISTORY,
  type HistoryLimits,
  type HistoryStatus,
} from "./history/history";
export { commandLabel } from "./history/labels";
export type { HoverEntry, HoverKind, HoverResult } from "./hover/hover";
export * from "./layout";
export { hashText as metroHash, readMetroHeader } from "./metro/format";
export { LINE_COLOURS } from "./metro/lines";
export {
  METRO_MMD_PATH,
  METRO_SVG_PATH,
} from "./metro/paths";
export {
  type MetroFile,
  type MetroFileLine,
  readMetroFile,
} from "./metro/read";
export { svgSourceHash } from "./metro/svg";
export type {
  Binding,
  ConfigIncludeModel,
  FileModel,
  ResolvedEntry,
  ResolvedInclude,
  ScriptIncludeModel,
} from "./model/file-model";
export {
  type BinaryFile,
  type ModelChange,
  type ModelEvent,
  openProject,
  type ProjectFile,
  ProjectModel,
  type ProjectModelOptions,
  type TextFile,
} from "./model/project";
export { isModuleSpecPath } from "./module-spec/sibling";
export type {
  ModuleSpecUpdatePreview,
  ModuleSpecView,
  ParsedSpec,
  SpecParam,
  SpecToolRow,
} from "./module-spec/types";
export { defaultWorkflowRef } from "./navigation";
export { installedPackVersions } from "./packs";
export { loadPalette } from "./palette";
export {
  isOperatorKey,
  needsPicker,
  type PaletteAction,
  paletteAction,
} from "./palette-actions";
export type {
  IncludeCandidate,
  IncludeCandidateKind,
  IncludeCandidatesRequest,
  IncludeChoice,
  PaletteAddPlan,
  PaletteAddRequest,
  PlacementMatch,
} from "./palette-add";
export { paletteItemCount, queryTerms, searchPalette } from "./palette-search";
export type { NestedParam, PipelineNames } from "./pipeline-call";
export type {
  ConfigChoice,
  ConfigParamRead,
  ImportPipelinePlan,
  ImportPipelineRequest,
  PipelineChoices,
  PipelineEntryRequest,
  PipelineEntryResult,
  PipelineReview,
  PipelineReviewRequest,
} from "./pipeline-import";
export { reviewedConfigs } from "./pipeline-import";
export {
  type PluginScopes,
  pluginConfigNodes,
  pluginsKey,
} from "./plugins/config-scopes";
export type { DeclaredPlugin } from "./plugins/declared";
export {
  type PluginPaletteGroup,
  type PluginPaletteItem,
  pluginPaletteGroup,
  searchPluginGroups,
} from "./plugins/palette";
export {
  type DocumentationTarget,
  documentationTarget,
  documentationTargets,
  filterProblemGroups,
  NO_FILTER,
  nodeAtRange,
  outermostRegistryFolder,
  type ProblemCounts,
  type ProblemFilter,
  type ProblemGroup,
  type ProblemSections,
  type ProblemsView,
  type ProblemTarget,
  problemKey,
  problemSections,
  problemsView,
  problemTarget,
  registryFolderOf,
} from "./problems";
export { projectionCoverage } from "./projection/coverage";
export type {
  FreeRead,
  StatementVariables,
  Write,
} from "./projection/free-variables";
export { statementVariables } from "./projection/free-variables";
export { formatNodeKey, parseNodeKey } from "./projection/keys";
export {
  createProjector,
  type Projector,
  type ProjectorOptions,
} from "./projection/project";
export { formatFlowType, formatType } from "./projection/types";
export { installChecksum } from "./registry/checksum";
export type {
  RegistryModuleInfo,
  RegistryStatus,
  SnapshotState,
} from "./registry/status";
export {
  canUpdate,
  localCopyFolder,
  registryStatus,
  upstreamUrl,
} from "./registry/status";
export {
  legacyShare,
  type ParseFailure,
  type ProjectReport,
  projectReport,
  type StyleCounts,
} from "./report/report";
export { formFromOffers } from "./schema/start";
export {
  type SchemaStatus,
  type SchemaSummary,
  schemaStatus,
  schemaSummary,
} from "./schema/summary";
export {
  createEngineService,
  type EngineServiceOptions,
} from "./service/service";
export type {
  Applied,
  ApplyOptions,
  ApplyOutcome,
  CalleeRequest,
  CallPathResult,
  ClipboardSummary,
  ConfigViewResult,
  ConnectionTargetsRequest,
  ConnectionTargetsResult,
  Copied,
  CopyRequest,
  DeclarationCode,
  DeclarationCodeResult,
  DeclarationFormResult,
  DiagnosticsResult,
  DocsPublishingPreview,
  DocsViewResult,
  DraftDiagnosticsRequest,
  DraftDiagnosticsResult,
  EngineApi,
  EngineRefusal,
  EngineRefusalCode,
  FileSummary,
  FreshName,
  HistoryOutcome,
  HoverRequest,
  ImportPipelinePlanResult,
  IncludeCandidatesResult,
  LoadPhase,
  LoadProgress,
  MetroPreview,
  MetroSvgChange,
  MetroSvgWrite,
  MigrationPreview,
  NodeDetailsResult,
  OpenRequest,
  OutlineResult,
  PaletteAddPlanResult,
  PasteAlias,
  Pasted,
  PasteRequest,
  PipelineReviewResult,
  PluginsResult,
  PortDropResult,
  ProjectChange,
  ProjectFiles,
  ProjectionResult,
  ProjectSummary,
  RegistryFolder,
  RegistryInsertPlanResult,
  SamplesheetsResult,
  SchemaKindResult,
  SchemaViewResult,
  Undone,
} from "./service/types";
export {
  type Equivalence,
  equivalent,
  normaliseText,
} from "./source/equivalent";
export { type TopLevelItem, topLevelItems } from "./source/items";
export { languageOf } from "./source/language";
export { loadParser } from "./source/parser";
export { printSourceFile } from "./source/print";
export { createSourceFile } from "./source/source-file";
export { verifyModel } from "./source/verify";
export {
  BLANK_TEMPLATE,
  type TemplateCard,
  type TemplateList,
  templateFiles,
  templateList,
} from "./templates";
